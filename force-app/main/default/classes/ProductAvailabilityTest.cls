@IsTest
private class ProductAvailabilityTest {
  @TestSetup
  static void assignStockOrderPermissions() {
    Id permissionSetId = [
      SELECT Id
      FROM PermissionSet
      WHERE Name = 'Stock_Orders'
      LIMIT 1
    ]
    .Id;
    if (
      [
        SELECT COUNT()
        FROM PermissionSetAssignment
        WHERE
          AssigneeId = :UserInfo.getUserId()
          AND PermissionSetId = :permissionSetId
      ] == 0
    ) {
      insert new PermissionSetAssignment(
        AssigneeId = UserInfo.getUserId(),
        PermissionSetId = permissionSetId
      );
    }
  }

  @IsTest
  static void createsProductForSelectedAccountsAndEnforcesAvailability() {
    System.runAs(new User(Id = UserInfo.getUserId())) {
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
        'Keyboard',
        'A keyboard',
        'KEY-1',
        null,
        3,
        10.25,
        new List<Id>{ accounts[0].Id, accounts[1].Id }
      );
      Test.stopTest();

      List<Account_Product__c> links = [
        SELECT Account__c
        FROM Account_Product__c
        WHERE Product__c = :productId
      ];
      System.assertEquals(2, links.size());
      System.assertEquals(
        1,
        ProductController.getProducts(accounts[0].Id).size()
      );
      System.assertEquals(
        1,
        ProductController.getProducts(accounts[1].Id).size()
      );
      System.assertEquals(
        0,
        ProductController.getProducts(accounts[2].Id).size()
      );
      System.assertEquals(
        10.25,
        ProductController.getPrice(productId, accounts[0].Id)
      );

      CartLineInput item = new CartLineInput();
      item.productId = productId;
      item.quantity = 2;
      Id orderId = OrderController.createOrder(
        accounts[0].Id,
        new List<CartLineInput>{ item }
      );
      OrderItem orderItem = [
        SELECT Quantity, UnitPrice
        FROM OrderItem
        WHERE OrderId = :orderId
        LIMIT 1
      ];
      System.assertEquals(2, orderItem.Quantity);
      System.assertEquals(10.25, orderItem.UnitPrice);
      System.assertEquals(
        3,
        [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :productId]
        .Stock_Quantity__c
      );
      System.assertEquals(1, OrderController.getStockOrders().size());
      System.assertEquals(orderId, OrderController.getOrders()[0].id);
      OrderController.receiveStockOrder(orderId);
      System.assertEquals(
        5,
        [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :productId]
        .Stock_Quantity__c
      );
      System.assertEquals(
        true,
        [SELECT Stock_Received__c FROM Order WHERE Id = :orderId]
        .Stock_Received__c
      );
      try {
        OrderController.receiveStockOrder(orderId);
        System.assert(false, 'An order must not be received twice.');
      } catch (AuraHandledException expected) {
        System.assertNotEquals(null, expected);
      }
      System.assertEquals(
        5,
        [SELECT Stock_Quantity__c FROM Product2 WHERE Id = :productId]
        .Stock_Quantity__c
      );
      try {
        OrderController.createOrder(
          accounts[2].Id,
          new List<CartLineInput>{ item }
        );
        System.assert(false, 'An unassigned product must not be orderable.');
      } catch (AuraHandledException expected) {
        System.assertNotEquals(null, expected);
      }
    }
  }

  @IsTest
  static void rejectsReceivingOtherOrdersAndMissingStock() {
    System.runAs(new User(Id = UserInfo.getUserId())) {
      Account account = new Account(Name = 'Account');
      insert account;
      Id standardBookId = Test.getStandardPricebookId();
      update new Pricebook2(Id = standardBookId, IsActive = true);
      Id productId = ProductController.createProduct(
        'Product',
        null,
        null,
        null,
        1,
        10,
        new List<Id>{ account.Id }
      );
      CartLineInput item = new CartLineInput();
      item.productId = productId;
      item.quantity = 2;
      Id stockOrderId = OrderController.createOrder(
        account.Id,
        new List<CartLineInput>{ item }
      );
      Order unrelated = new Order(
        AccountId = account.Id,
        EffectiveDate = Date.today(),
        Status = 'Draft'
      );
      insert unrelated;
      try {
        OrderController.receiveStockOrder(unrelated.Id);
        System.assert(
          false,
          'Unrelated orders must not be received as stock orders.'
        );
      } catch (AuraHandledException expected) {
        System.assertNotEquals(null, expected);
      }
      update new Product2(Id = productId, Stock_Quantity__c = null);
      try {
        OrderController.receiveStockOrder(stockOrderId);
        System.assert(false, 'Missing stock must be resolved before receipt.');
      } catch (AuraHandledException expected) {
        System.assertNotEquals(null, expected);
      }
      System.assertEquals(
        false,
        [SELECT Stock_Received__c FROM Order WHERE Id = :stockOrderId]
        .Stock_Received__c
      );
    }
  }

  @IsTest
  static void rejectsMissingAndEmptyStockOrders() {
    System.runAs(new User(Id = UserInfo.getUserId())) {
      Account account = new Account(Name = 'Account');
      insert account;
      Order emptyOrder = new Order(
        AccountId = account.Id,
        EffectiveDate = Date.today(),
        Status = 'Draft',
        Stock_Order__c = true
      );
      insert emptyOrder;
      for (Id orderId : new List<Id>{ null, emptyOrder.Id }) {
        try {
          OrderController.receiveStockOrder(orderId);
          System.assert(
            false,
            'A missing or empty stock order must not be received.'
          );
        } catch (AuraHandledException expected) {
          System.assertNotEquals(null, expected);
        }
      }
      System.assertEquals(
        false,
        [SELECT Stock_Received__c FROM Order WHERE Id = :emptyOrder.Id]
        .Stock_Received__c
      );
    }
  }

  @IsTest
  static void rejectsMissingOrDuplicateAccounts() {
    Account account = new Account(Name = 'Customer');
    insert account;
    try {
      ProductController.createProduct(
        'Keyboard',
        null,
        null,
        null,
        1,
        10,
        new List<Id>{ account.Id, account.Id }
      );
      System.assert(false, 'Duplicate accounts must be rejected.');
    } catch (AuraHandledException expected) {
      System.assertNotEquals(null, expected);
    }
    System.assertEquals(
      0,
      [SELECT COUNT() FROM Product2 WHERE Name = 'Keyboard']
    );
  }
}
