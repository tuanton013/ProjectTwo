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

    // Build the product and quantity input used when creating or editing an order.
    private static CartLineInput line(Id productId, Integer quantity) {
        CartLineInput item = new CartLineInput();
        item.productId = productId;
        item.quantity = quantity;
        return item;
    }

    // Create two products with known stock, standard prices, and account links.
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

    // Customer edits adjust only the quantity difference and preserve existing line prices.
    @IsTest
    static void editsCustomerItemsAndAdjustsOnlyTheStockDifference() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Account account = new Account(Name = 'Account');
            Customer__c customer = new Customer__c(Name = 'Customer');
            insert account;
            insert customer;
            // Starting catalog: First  = stock 5, current unit price 10.
            //                   Second = stock 3, current unit price 10.
            // These are available stock quantities, not quantities in the order.
            List<Product2> products = productsFor(account);
            // Buy 2 First at 10 each. Order: First x 2 at 10.
            // Stock afterward: First = 5 - 2 = 3; Second = 3.
            Id orderId = CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ line(products[0].Id, 2) });
            // Snapshot: First x 2 at 10. The controller checks this against the saved order.
            OrderEditorData beforeEdit = OrderEditingController.getOrderForEdit(orderId, 'customer');
            // Change the catalog prices: First = 15, Second = 20.
            // The existing order line still has its saved price of 10.
            List<PriceBookEntry> updates = new List<PriceBookEntry>();
            List<PricebookEntry> entries = [
                SELECT Id, Product2Id, UnitPrice FROM PricebookEntry WHERE Product2Id IN :products
            ];
            for (PricebookEntry entry : entries) {
                updates.add(new PricebookEntry(
                    Id = entry.Id,
                    UnitPrice = entry.Product2Id == products[0].Id ? 15 : 20
                ));
            }
            update updates;

            // Edit the order to First x 1 and Second x 2.
            // Expected order: First x 1 at its saved price of 10; Second x 2 at 20.
            OrderEditingController.saveOrder(orderId, 'customer', beforeEdit.lines,
                new List<CartLineInput>{ line(products[0].Id, 1), line(products[1].Id, 2) });
            // Expected stock: First = 3 + 1 returned = 4; Second = 3 - 2 ordered = 1.
            Map<Id, Product2> stock = new Map<Id, Product2>([
                SELECT Stock_Quantity__c FROM Product2 WHERE Id IN :products
            ]);
            System.assertEquals(4, stock.get(products[0].Id).Stock_Quantity__c);
            System.assertEquals(1, stock.get(products[1].Id).Stock_Quantity__c);
            // Index the saved order lines by product so their prices can be checked.
            Map<Id, Customer_Order_Item__c> linesByProduct = new Map<Id, Customer_Order_Item__c>();
            for (Customer_Order_Item__c item : [
                SELECT Product__c, Unit_Price__c FROM Customer_Order_Item__c WHERE Customer_Order__c = :orderId
            ]) {
                linesByProduct.put(item.Product__c, item);
            }
            System.assertEquals(2, linesByProduct.size());
            System.assertEquals(10, linesByProduct.get(products[0].Id).Unit_Price__c);
            System.assertEquals(20, linesByProduct.get(products[1].Id).Unit_Price__c);

            // The old snapshot still says First x 2 at 10, so an empty-order save must fail.
            // The saved order remains First x 1 and Second x 2.
            try {
                OrderEditingController.saveOrder(orderId, 'customer', beforeEdit.lines, new List<CartLineInput>());
                System.assert(false, 'A stale editor must not overwrite newer changes.');
            } catch (AuraHandledException expected) {
                System.assertNotEquals(null, expected);
            }
            // Load the current snapshot, then save an empty order.
            // Return First x 1 and Second x 2: stock becomes First = 5, Second = 3.
            OrderEditorData current = OrderEditingController.getOrderForEdit(orderId, 'customer');
            OrderEditingController.saveOrder(orderId, 'customer', current.lines, new List<CartLineInput>());
            stock = new Map<Id, Product2>([SELECT Stock_Quantity__c FROM Product2 WHERE Id IN :products]);
            System.assertEquals(5, stock.get(products[0].Id).Stock_Quantity__c);
            System.assertEquals(3, stock.get(products[1].Id).Stock_Quantity__c);
            System.assertEquals(0, [SELECT COUNT() FROM Customer_Order_Item__c WHERE Customer_Order__c = :orderId]);
        }
    }

    // Reject edits when the original deduction is unknown or additional stock is insufficient.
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
            // Ordering two leaves three in stock; increasing to six would require four more.
            Id orderId = CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ line(products[0].Id, 2) });
            OrderEditorData original = OrderEditingController.getOrderForEdit(orderId, 'customer');
            try {
                OrderEditingController.saveOrder(orderId, 'customer', original.lines,
                    new List<CartLineInput>{ line(products[0].Id, 6) });
                System.assert(false, 'An increase larger than available stock must be rejected.');
            } catch (AuraHandledException expected) {
                System.assertNotEquals(null, expected);
            }
            // A rejected edit leaves both the stock and the existing order line unchanged.
            System.assertEquals(3, [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :firstProductId].Stock_Quantity__c);
            System.assertEquals(2, [SELECT Quantity__c FROM Customer_Order_Item__c WHERE Customer_Order__c = :orderId].Quantity__c);
        }
    }

    // Stock-order edits do not affect inventory until receipt, after which editing is blocked.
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
