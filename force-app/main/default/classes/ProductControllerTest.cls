/**
 * This class contains unit tests for validating the behavior of Apex classes
 * and triggers.
 *
 * Unit tests are class methods that verify whether a particular piece
 * of code is working properly. Unit test methods take no arguments,
 * commit no data to the database, and are flagged with the testMethod
 * keyword in the method definition.
 *
 * All test methods in an org are executed whenever Apex code is deployed
 * to a production org to confirm correctness, ensure code
 * coverage, and prevent regressions. All Apex classes are
 * required to have at least 75% code coverage in order to be deployed
 * to a production org. In addition, all triggers must have some code coverage.
 * 
 * The @isTest class annotation indicates this class only contains test
 * methods. Classes defined with the @isTest annotation do not count against
 * the org size limit for all Apex scripts.
 *
 * See the Apex Language Reference for more information about Testing and Code Coverage.
 */
@isTest
private class ProductControllerTest {

    @isTest
    static void testGetProductsForAccount() {
        Account account = new Account(Name = 'Test Account');
        insert account;

        Product2 linkedActive = new Product2(
            Name = 'Linked Active Product',
            ProductCode = 'LAP001',
            IsActive = true,
            Stock_Quantity__c = 10
        );
        Product2 linkedInactive = new Product2(
            Name = 'Linked Inactive Product',
            ProductCode = 'LIP002',
            IsActive = false,
            Stock_Quantity__c = 10
        );
        Product2 unlinkedActive = new Product2(
            Name = 'Unlinked Active Product',
            ProductCode = 'UAP003',
            IsActive = true,
            Stock_Quantity__c = 10
        );
        insert new List<Product2>{ linkedActive, linkedInactive, unlinkedActive };

        insert new List<Account_Product__c>{
            new Account_Product__c(Account__c = account.Id, Product__c = linkedActive.Id),
            new Account_Product__c(Account__c = account.Id, Product__c = linkedInactive.Id)
        };

        Test.startTest();
        List<Product2> result = ProductController.getProducts(account.Id);
        Test.stopTest();

        System.assertEquals(1, result.size(), 'Only linked, active products should be returned');
        System.assertEquals(linkedActive.Id, result[0].Id);
        System.assertEquals('Linked Active Product', result[0].Name);
    }

    @isTest
    static void testGetLowStockProducts(){
        Product2 lowStock = new Product2(
            Name = 'Low Stock Product',
            ProductCode = 'LSP001',
            IsActive = true,
            Stock_Quantity__c = 2
        );
        Product2 sufficientStock = new Product2(
            Name = 'Sufficient Stock Product',
            ProductCode = 'SSP002',
            IsActive = true,
            Stock_Quantity__c = 10
        );
        insert new List<Product2>{ lowStock, sufficientStock };

        Test.startTest();
        List<Product2> result = ProductController.getLowStockProducts();
        Test.stopTest();

        System.assertEquals(1, result.size(), 'Only low stock products should be returned');
        System.assertEquals(lowStock.Id, result[0].Id);
        System.assertEquals('Low Stock Product', result[0].Name);
    }

    @isTest
    static void testGetLowStockProductsEmpty(){
        Test.startTest();
        List<Product2> result = ProductController.getLowStockProducts();
        Test.stopTest();

        System.assertEquals(0, result.size(), 'No low stock products should be returned');
    }

    @isTest
    static void testGetProductsForAccountEmpty() {
        Account account = new Account(Name = 'Empty Account');
        insert account;

        Test.startTest();
        List<Product2> result = ProductController.getProducts(account.Id);
        Test.stopTest();

        System.assertEquals(0, result.size(), 'No products should be returned for an account with no linked products');
    }

    @isTest
    static void testGetInventory(){
        Product2 linkedProduct = new Product2(
            Name = 'Inventory Product',
            ProductCode = 'IP001',
            Family = 'Hardware',
            IsActive = true,
            Stock_Quantity__c = 5
        );
        Product2 unlinkedProduct = new Product2(
            Name = 'Another Inventory Product',
            ProductCode = 'AIP002',
            IsActive = true,
            Stock_Quantity__c = 8
        );
        Product2 inactiveProduct = new Product2(
            Name = 'Inactive Inventory Product',
            ProductCode = 'IIP003',
            IsActive = false,
            Stock_Quantity__c = 3
        );
        insert new List<Product2>{ linkedProduct, unlinkedProduct, inactiveProduct };

        Account firstAccount = new Account(Name = 'First Inventory Account');
        Account secondAccount = new Account(Name = 'Second Inventory Account');
        insert new List<Account>{ firstAccount, secondAccount };

        insert new List<Account_Product__c>{
            new Account_Product__c(
                Account__c = firstAccount.Id,
                Product__c = linkedProduct.Id
            ),
            new Account_Product__c(
                Account__c = secondAccount.Id,
                Product__c = linkedProduct.Id
            )
        };

        Test.startTest();
        List<ProductController.InventoryRow> result = ProductController.getInventory();
        Test.stopTest();

        System.assertEquals(2, result.size(), 'Only active products should be included');

        Map<Id, ProductController.InventoryRow> rowsById =
            new Map<Id, ProductController.InventoryRow>();
        for (ProductController.InventoryRow row : result) {
            rowsById.put(row.id, row);
        }

        System.assertEquals(false, rowsById.containsKey(inactiveProduct.Id),
            'Inactive products should not be included');

        ProductController.InventoryRow linkedRow = rowsById.get(linkedProduct.Id);
        System.assertNotEquals(null, linkedRow);
        System.assertEquals('Inventory Product', linkedRow.name);
        System.assertEquals('IP001', linkedRow.productCode);
        System.assertEquals('Hardware', linkedRow.family);
        System.assertEquals(5, linkedRow.stockQuantity);
        System.assertEquals(
            'First Inventory Account, Second Inventory Account',
            linkedRow.accountNames
        );

        ProductController.InventoryRow unlinkedRow = rowsById.get(unlinkedProduct.Id);
        System.assertNotEquals(null, unlinkedRow);
        System.assertEquals('', unlinkedRow.accountNames,
            'A product with no account links should have an empty accountNames value');
    }

    @isTest
    public static void testGetPrice(){
        Product2 linkedProduct = new Product2(
            Name = 'Inventory Product',
            ProductCode = 'IP001',
            Family = 'Hardware',
            IsActive = true,
            Stock_Quantity__c = 5
        );
        insert linkedProduct;

        Account firstAccount = new Account(Name = 'First Inventory Account');
        insert firstAccount;

        Account_Product__c accountProduct = new Account_Product__c(
            Account__c = firstAccount.Id,
            Product__c = linkedProduct.Id
        );
        insert accountProduct;

        Id activePriceBookId = Test.getStandardPricebookId();
        update new Pricebook2(
            Id = activePriceBookId,
            IsActive = true
        );

        // create a price book entry for the linked product
        PricebookEntry priceBookEntry = new PricebookEntry(
            Pricebook2Id = activePriceBookId,
            Product2Id = linkedProduct.Id,
            UnitPrice = 100,
            IsActive = true
        );
        insert priceBookEntry;

        Test.startTest();
        // call the method being tested
        Decimal price = ProductController.getPrice(linkedProduct.Id, firstAccount.Id);
        Test.stopTest();
        // verify the result
        System.assertEquals(100, price, 'The price should match the price book entry');
    }

    @isTest
    public static void testGetAccounts(){
        Account firstAccount = new Account(Name = 'First Inventory Account');
        insert firstAccount;
        Account secondAccount = new Account(Name = 'Second Inventory Account');
        insert secondAccount;

        List<Account> accounts = ProductController.getAccounts();
        System.assertEquals(2, accounts.size(), 'There should be two accounts returned');
        Set<Id> accountIds = new Set<Id>();
        for (Account acc : accounts) {
            accountIds.add(acc.Id);
        }
        System.assert(accountIds.contains(firstAccount.Id), 'First account should be included');
        System.assert(accountIds.contains(secondAccount.Id), 'Second account should be included');
    }

    @isTest
    public static void testCreateProduct(){
        List<Account> accounts = new List<Account>{
            new Account(Name = 'First Inventory Account'),
            new Account(Name = 'Second Inventory Account')
        };
        insert accounts;

        Id standardPricebookId = Test.getStandardPricebookId();
        update new Pricebook2(
            Id = standardPricebookId,
            IsActive = true
        );

        List<Id> accountIds = new List<Id>{
            accounts[0].Id,
            accounts[1].Id
        };

        Test.startTest();
        Id productId = ProductController.createProduct(
            'New Inventory Product',
            'This is a new inventory product',
            'NIP001',
            'Hardware',
            10,
            100,
            accountIds
        );
        Test.stopTest();

        Product2 createdProduct = [
            SELECT Name, Description, ProductCode, Family,
                   Stock_Quantity__c, IsActive
            FROM Product2
            WHERE Id = :productId
        ];
        System.assertEquals('New Inventory Product', createdProduct.Name);
        System.assertEquals('NIP001', createdProduct.ProductCode);
        System.assertEquals('Hardware', createdProduct.Family);
        System.assertEquals(10, createdProduct.Stock_Quantity__c);
        System.assertEquals(true, createdProduct.IsActive);

        PricebookEntry createdEntry = [
            SELECT UnitPrice, IsActive
            FROM PricebookEntry
            WHERE Product2Id = :productId
              AND Pricebook2Id = :standardPricebookId
        ];
        System.assertEquals(100, createdEntry.UnitPrice);
        System.assertEquals(true, createdEntry.IsActive);

        List<Account_Product__c> links = [
            SELECT Account__c
            FROM Account_Product__c
            WHERE Product__c = :productId
        ];
        System.assertEquals(2, links.size(),
            'The product should be linked to both selected accounts');

        Set<Id> linkedAccountIds = new Set<Id>();
        for (Account_Product__c link : links) {
            linkedAccountIds.add(link.Account__c);
        }
        System.assert(linkedAccountIds.contains(accounts[0].Id));
        System.assert(linkedAccountIds.contains(accounts[1].Id));
    }
}