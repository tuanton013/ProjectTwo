@IsTest
private class ProductAvailabilityTest {
    @IsTest
    static void createsProductForSelectedAccountsAndEnforcesAvailability() {
        List<Account> accounts = new List<Account>{
            new Account(Name = 'First'),
            new Account(Name = 'Second'),
            new Account(Name = 'Unassigned')
        };
        insert accounts;
        Id standardBookId = Test.getStandardPricebookId();
        update new Pricebook2(Id = standardBookId, IsActive = true);

        Test.startTest();
        Id productId = ProductController.createProduct(
            'Keyboard', 'A keyboard', 'KEY-1', null, 3, 10.25,
            new List<Id>{ accounts[0].Id, accounts[1].Id }
        );
        Test.stopTest();

        List<Account_Product__c> links = [
            SELECT Account__c FROM Account_Product__c WHERE Product__c = :productId
        ];
        System.assertEquals(2, links.size());
        System.assertEquals(1, ProductController.getProducts(accounts[0].Id).size());
        System.assertEquals(1, ProductController.getProducts(accounts[1].Id).size());
        System.assertEquals(0, ProductController.getProducts(accounts[2].Id).size());
        System.assertEquals(10.25, ProductController.getPrice(productId, accounts[0].Id));

        CartLineInput item = new CartLineInput();
        item.productId = productId;
        item.quantity = 2;
        Id orderId = OrderController.createOrder(accounts[0].Id, new List<CartLineInput>{ item });
        OrderItem orderItem = [
            SELECT Quantity, UnitPrice FROM OrderItem WHERE OrderId = :orderId LIMIT 1
        ];
        System.assertEquals(2, orderItem.Quantity);
        System.assertEquals(10.25, orderItem.UnitPrice);
        try {
            OrderController.createOrder(accounts[2].Id, new List<CartLineInput>{ item });
            System.assert(false, 'An unassigned product must not be orderable.');
        } catch (AuraHandledException expected) {
            System.assertNotEquals(null, expected);
        }
    }

    @IsTest
    static void rejectsMissingOrDuplicateAccounts() {
        Account account = new Account(Name = 'Customer');
        insert account;
        try {
            ProductController.createProduct(
                'Keyboard', null, null, null, 1, 10,
                new List<Id>{ account.Id, account.Id }
            );
            System.assert(false, 'Duplicate accounts must be rejected.');
        } catch (AuraHandledException expected) {
            System.assertNotEquals(null, expected);
        }
        System.assertEquals(0, [SELECT COUNT() FROM Product2 WHERE Name = 'Keyboard']);
    }
}