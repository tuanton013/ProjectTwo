@IsTest
private class CustomerOrderControllerTest {
    @TestSetup
    static void assignCustomerOrderPermissions() {
        Id permissionSetId = [SELECT Id FROM PermissionSet WHERE Name = 'Customer_Orders' LIMIT 1].Id;
        if ([SELECT COUNT() FROM PermissionSetAssignment
            WHERE PermissionSetId = :permissionSetId AND AssigneeId = :UserInfo.getUserId()] == 0) {
            insert new PermissionSetAssignment(PermissionSetId = permissionSetId, AssigneeId = UserInfo.getUserId());
        }
    }

    @IsTest
    static void ordersBothAccountLinkedAndUnlinkedProducts() {
        Customer__c customer = new Customer__c(Name = 'External customer');
        Account account = new Account(Name = 'Employee account');
        insert customer;
        insert account;
        Id standardBookId = Test.getStandardPricebookId();
        update new Pricebook2(Id = standardBookId, IsActive = true);
        String longProductName = 'Linked keyboard 01234567890123456789012345678901234567890123456789012345678901234567890123456789';
        Product2 linked = new Product2(Name = longProductName, IsActive = true, Stock_Quantity__c = 5);
        Product2 unlinked = new Product2(Name = 'Unlinked', IsActive = true, Stock_Quantity__c = 1);
        Product2 inactive = new Product2(Name = 'Inactive', IsActive = false);
        insert new List<Product2>{ linked, unlinked, inactive };
        insert new List<PricebookEntry>{
            new PricebookEntry(Pricebook2Id = standardBookId, Product2Id = linked.Id, UnitPrice = 10, IsActive = true),
            new PricebookEntry(Pricebook2Id = standardBookId, Product2Id = unlinked.Id, UnitPrice = 5, IsActive = true)
        };
        Account_Product__c link = new Account_Product__c(Account__c = account.Id, Product__c = linked.Id);
        if (!Account_Product__c.Name.getDescribe().isAutoNumber()) {
            link.Name = 'Linked';
        }
        insert link;

        Test.startTest();
        List<Product2> products = CustomerOrderController.getProducts();
        System.assertEquals(10, CustomerOrderController.getPrice(customer.Id, linked.Id));
        CartLineInput first = new CartLineInput();
        first.productId = linked.Id;
        first.quantity = 2;
        first.price = 1;
        CartLineInput second = new CartLineInput();
        second.productId = unlinked.Id;
        second.quantity = 1;
        Id orderId = CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ first, second });
        List<CustomerOrderController.CustomerOrderRow> trackedOrders = CustomerOrderController.getCustomerOrders();
        Test.stopTest();

        System.assertEquals(2, products.size());
        System.assertEquals(1, trackedOrders.size());
        System.assertEquals(orderId, trackedOrders[0].id);
        System.assertEquals(25, trackedOrders[0].TotalPrice);
        System.assertEquals(3, trackedOrders[0].TotalItems);
        Customer_Order__c order = [SELECT Name, Customer__c FROM Customer_Order__c WHERE Id = :orderId];
        System.assertEquals(customer.Id, order.Customer__c);
        System.assertEquals('Order - External customer', order.Name);
        Map<Id, Customer_Order_Item__c> itemsByProduct = new Map<Id, Customer_Order_Item__c>();
        for (Customer_Order_Item__c item : [
            SELECT Name, Product__c, Product_Name__c, Quantity__c, Unit_Price__c
            FROM Customer_Order_Item__c WHERE Customer_Order__c = :orderId
        ]) {
            itemsByProduct.put(item.Product__c, item);
        }
        System.assertEquals(2, itemsByProduct.size());
        System.assertEquals(2, itemsByProduct.get(linked.Id).Quantity__c);
        System.assertEquals(longProductName.substring(0, 80), itemsByProduct.get(linked.Id).Name);
        System.assertEquals(longProductName, itemsByProduct.get(linked.Id).Product_Name__c);
        System.assertEquals(10, itemsByProduct.get(linked.Id).Unit_Price__c, 'The client price must not be trusted.');
        System.assertEquals(5, itemsByProduct.get(unlinked.Id).Unit_Price__c);
        Map<Id, Product2> stock = new Map<Id, Product2>([
            SELECT Stock_Quantity__c FROM Product2 WHERE Id IN :itemsByProduct.keySet()
        ]);
        System.assertEquals(3, stock.get(linked.Id).Stock_Quantity__c);
        System.assertEquals(0, stock.get(unlinked.Id).Stock_Quantity__c);
    }

    @IsTest
    static void rejectsMissingOrInsufficientStockWithoutChangingAnyProducts() {
        Customer__c customer = new Customer__c(Name = 'Customer');
        insert customer;
        Id standardBookId = Test.getStandardPricebookId();
        update new Pricebook2(Id = standardBookId, IsActive = true);
        Product2 available = new Product2(Name = 'Available', IsActive = true, Stock_Quantity__c = 5);
        Product2 unavailable = new Product2(Name = 'Unavailable', IsActive = true, Stock_Quantity__c = 1);
        insert new List<Product2>{ available, unavailable };
        insert new List<PricebookEntry>{
            new PricebookEntry(Pricebook2Id = standardBookId, Product2Id = available.Id, UnitPrice = 10, IsActive = true),
            new PricebookEntry(Pricebook2Id = standardBookId, Product2Id = unavailable.Id, UnitPrice = 10, IsActive = true)
        };
        CartLineInput first = new CartLineInput();
        first.productId = available.Id;
        first.quantity = 2;
        CartLineInput second = new CartLineInput();
        second.productId = unavailable.Id;
        second.quantity = 2;
        try {
            CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ first, second });
            System.assert(false, 'Insufficient stock must be rejected.');
        } catch (AuraHandledException expected) {
            System.assertNotEquals(null, expected);
        }
        update new Product2(Id = unavailable.Id, Stock_Quantity__c = null);
        try {
            CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ first, second });
            System.assert(false, 'Missing stock must be rejected.');
        } catch (AuraHandledException expected) {
            System.assertNotEquals(null, expected);
        }
        System.assertEquals(5, [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :available.Id].Stock_Quantity__c);
        System.assertEquals(null, [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :unavailable.Id].Stock_Quantity__c);
        System.assertEquals(0, [SELECT COUNT() FROM Customer_Order__c]);
        System.assertEquals(0, [SELECT COUNT() FROM Customer_Order_Item__c]);
    }

    @IsTest
    static void displaysZeroForAFreeOrderItem() {
        Customer__c customer = new Customer__c(Name = 'External customer');
        insert customer;
        Customer_Order__c order = new Customer_Order__c(Name = 'Free order', Customer__c = customer.Id);
        insert order;
        insert new Customer_Order_Item__c(
            Name = 'Free product',
            Customer_Order__c = order.Id,
            Product_Name__c = 'Free product',
            Quantity__c = 2,
            Unit_Price__c = 0
        );

        Test.startTest();
        List<CustomerOrderController.CustomerOrderRow> orders = CustomerOrderController.getCustomerOrders();
        Test.stopTest();

        System.assertEquals(1, orders.size());
        System.assertEquals(0, orders[0].TotalPrice);
        System.assertEquals(2, orders[0].TotalItems);
    }

    @IsTest
    static void rejectsInvalidAndUnpricedOrdersWithoutCreatingRecords() {
        Customer__c customer = new Customer__c(Name = 'External customer');
        insert customer;
        Product2 unpriced = new Product2(Name = 'Unpriced', IsActive = true);
        insert unpriced;
        CartLineInput line = new CartLineInput();
        line.productId = unpriced.Id;
        line.quantity = 1;
        try {
            CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ line });
            System.assert(false, 'Unpriced products must not be ordered.');
        } catch (AuraHandledException expected) {
            System.assertNotEquals(null, expected);
        }
        try {
            CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ line, line });
            System.assert(false, 'Duplicate products must be rejected.');
        } catch (AuraHandledException expected) {
            System.assertNotEquals(null, expected);
        }
        line.quantity = 0;
        try {
            CustomerOrderController.createOrder(customer.Id, new List<CartLineInput>{ line });
            System.assert(false, 'Non-positive quantities must be rejected.');
        } catch (AuraHandledException expected) {
            System.assertNotEquals(null, expected);
        }
        try {
            CustomerOrderController.createOrder(null, new List<CartLineInput>{ line });
            System.assert(false, 'A customer is required.');
        } catch (AuraHandledException expected) {
            System.assertNotEquals(null, expected);
        }
        System.assertEquals(0, [SELECT COUNT() FROM Customer_Order__c]);
        System.assertEquals(0, [SELECT COUNT() FROM Customer_Order_Item__c]);
    }
}
