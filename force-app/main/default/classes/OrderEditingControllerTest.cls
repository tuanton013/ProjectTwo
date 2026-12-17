@IsTest
private class OrderEditingControllerTest {
    @TestSetup
    static void assignPermissions() {
        // The editor uses user-mode queries and DML, just like the real UI.
        Set<String> names = new Set<String>{ 'Customer_Orders', 'Stock_Orders' };
        for (PermissionSet permissionSet : [SELECT Id FROM PermissionSet WHERE Name IN :names]) {
            if ([SELECT COUNT() FROM PermissionSetAssignment
                WHERE AssigneeId = :UserInfo.getUserId() AND PermissionSetId = :permissionSet.Id] == 0) {
                insert new PermissionSetAssignment(
                    AssigneeId = UserInfo.getUserId(), PermissionSetId = permissionSet.Id
                );
            }
        }
    }

    private static CartLineInput line(Id productId, Integer quantity) {
        CartLineInput item = new CartLineInput();
        item.productId = productId;
        item.quantity = quantity;
        return item;
    }

    private static List<Product2> productsFor(Account account) {
        Id bookId = Test.getStandardPricebookId();
        update new Pricebook2(Id = bookId, IsActive = true);
        List<Product2> products = new List<Product2>{
            new Product2(Name = 'First', IsActive = true, Stock_Quantity__c = 5),
            new Product2(Name = 'Second', IsActive = true, Stock_Quantity__c = 3)
        };
        insert products;
        List<PricebookEntry> entries = new List<PricebookEntry>();
        List<Account_Product__c> links = new List<Account_Product__c>();
        for (Product2 product : products) {
            entries.add(new PricebookEntry(
                Pricebook2Id = bookId, Product2Id = product.Id, UnitPrice = 10, IsActive = true
            ));
            Account_Product__c link = new Account_Product__c(Account__c = account.Id, Product__c = product.Id);
            if (!Account_Product__c.Name.getDescribe().isAutoNumber()) {
                link.Name = product.Name;
            }
            links.add(link);
        }
        insert entries;
        insert links;
        return products;
    }

    @IsTest
    static void editsCustomerItemsAndAdjustsOnlyTheStockDifference() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Account account = new Account(Name = 'Account');
            Customer__c customer = new Customer__c(Name = 'Customer');
            insert account;
            insert customer;
            List<Product2> products = productsFor(account);
            Id orderId = CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ line(products[0].Id, 2) });
            OrderEditorData beforeEdit = OrderEditingController.getOrderForEdit(orderId, 'customer');
            // Existing lines keep their saved price; new products use the current price.
            List<PricebookEntry> entries = [
                SELECT Id, Product2Id, UnitPrice FROM PricebookEntry WHERE Product2Id IN :products
            ];
            for (PricebookEntry entry : entries) {
                entry.UnitPrice = entry.Product2Id == products[0].Id ? 15 : 20;
            }
            update entries;

            OrderEditingController.saveOrder(orderId, 'customer', beforeEdit.lines,
                new List<CartLineInput>{ line(products[0].Id, 1), line(products[1].Id, 2) });
            Map<Id, Product2> stock = new Map<Id, Product2>([
                SELECT Stock_Quantity__c FROM Product2 WHERE Id IN :products
            ]);
            System.assertEquals(4, stock.get(products[0].Id).Stock_Quantity__c);
            System.assertEquals(1, stock.get(products[1].Id).Stock_Quantity__c);
            Map<Id, Customer_Order_Item__c> linesByProduct = new Map<Id, Customer_Order_Item__c>();
            for (Customer_Order_Item__c item : [
                SELECT Product__c, Unit_Price__c FROM Customer_Order_Item__c WHERE Customer_Order__c = :orderId
            ]) {
                linesByProduct.put(item.Product__c, item);
            }
            System.assertEquals(2, linesByProduct.size());
            System.assertEquals(10, linesByProduct.get(products[0].Id).Unit_Price__c);
            System.assertEquals(20, linesByProduct.get(products[1].Id).Unit_Price__c);

            try {
                OrderEditingController.saveOrder(orderId, 'customer', beforeEdit.lines, new List<CartLineInput>());
                System.assert(false, 'A stale editor must not overwrite newer changes.');
            } catch (AuraHandledException expected) {
                System.assertNotEquals(null, expected);
            }
            OrderEditorData current = OrderEditingController.getOrderForEdit(orderId, 'customer');
            OrderEditingController.saveOrder(orderId, 'customer', current.lines, new List<CartLineInput>());
            stock = new Map<Id, Product2>([SELECT Stock_Quantity__c FROM Product2 WHERE Id IN :products]);
            System.assertEquals(5, stock.get(products[0].Id).Stock_Quantity__c);
            System.assertEquals(3, stock.get(products[1].Id).Stock_Quantity__c);
            System.assertEquals(0, [SELECT COUNT() FROM Customer_Order_Item__c WHERE Customer_Order__c = :orderId]);
        }
    }

    @IsTest
    static void rejectsUnknownCustomerStockAndInsufficientIncreases() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Account account = new Account(Name = 'Account');
            Customer__c customer = new Customer__c(Name = 'Customer');
            insert account;
            insert customer;
            List<Product2> products = productsFor(account);
            Id firstProductId = products[0].Id;
            Customer_Order__c oldOrder = new Customer_Order__c(Name = 'Old', Customer__c = customer.Id);
            insert oldOrder;
            try {
                OrderEditingController.getOrderForEdit(oldOrder.Id, 'customer');
                System.assert(false, 'An order with unknown stock deduction must be blocked.');
            } catch (AuraHandledException expected) {
                System.assertNotEquals(null, expected);
            }
            Id orderId = CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ line(products[0].Id, 2) });
            OrderEditorData original = OrderEditingController.getOrderForEdit(orderId, 'customer');
            try {
                OrderEditingController.saveOrder(orderId, 'customer', original.lines,
                    new List<CartLineInput>{ line(products[0].Id, 6) });
                System.assert(false, 'An increase larger than available stock must be rejected.');
            } catch (AuraHandledException expected) {
                System.assertNotEquals(null, expected);
            }
            System.assertEquals(3, [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :firstProductId].Stock_Quantity__c);
            System.assertEquals(2, [SELECT Quantity__c FROM Customer_Order_Item__c WHERE Customer_Order__c = :orderId].Quantity__c);
        }
    }

    @IsTest
    static void editsStockOrderBeforeReceiptButNotAfter() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Account account = new Account(Name = 'Account');
            insert account;
            List<Product2> products = productsFor(account);
            Id firstProductId = products[0].Id;
            Id orderId = OrderController.createOrder(account.Id, new List<CartLineInput>{ line(products[0].Id, 2) });
            OrderEditorData original = OrderEditingController.getOrderForEdit(orderId, 'account');
            OrderEditingController.saveOrder(orderId, 'account', original.lines,
                new List<CartLineInput>{ line(products[0].Id, 1), line(products[1].Id, 2) });
            System.assertEquals(5, [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :firstProductId].Stock_Quantity__c);
            OrderController.receiveStockOrder(orderId);
            System.assertEquals(6, [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :firstProductId].Stock_Quantity__c);
            try {
                OrderEditingController.getOrderForEdit(orderId, 'account');
                System.assert(false, 'A received order must not be editable.');
            } catch (AuraHandledException expected) {
                System.assertNotEquals(null, expected);
            }
        }
    }
}
