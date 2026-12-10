public with sharing class ProductController {

    @AuraEnabled
    public static List<Product2> getProducts(Id accountId){
        requireAccessibleAccount(accountId);
        // The subquery finds products linked to this account; unlinked products stay hidden.
        return [
            SELECT Id, Name, ProductCode, Family, Description, Stock_Quantity__c
            FROM Product2
            WHERE IsActive = true AND Id IN (
                SELECT Product__c FROM Account_Product__c WHERE Account__c = :accountId
            )
            WITH USER_MODE
        ];
    }

    @AuraEnabled
    public static List<Product2> getlowStockProducts(){
        try {
            return [SELECT Id, Name, ProductCode, Family, Description, Stock_Quantity__c FROM Product2 WHERE ISACTIVE = true AND Stock_Quantity__c < 5];
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    public class InventoryRow {
        @AuraEnabled public Id id;
        @AuraEnabled public String name;
        @AuraEnabled public String productCode;
        @AuraEnabled public String family;
        @AuraEnabled public Decimal stockQuantity;
        @AuraEnabled public String accountNames;
    }

    @AuraEnabled(cacheable=true)
    public static List<InventoryRow> getInventory(){
        try {
            List<Product2> products = [
                SELECT Id, Name, ProductCode, Family, Stock_Quantity__c
                FROM Product2 WHERE IsActive = true WITH USER_MODE ORDER BY Name
            ];
            // A product can be linked to several accounts, so collect the names per product.
            Map<Id, List<String>> namesByProduct = new Map<Id, List<String>>();
            for (Account_Product__c link : [
                SELECT Product__c, Account__r.Name FROM Account_Product__c
                WHERE Product__c IN :products WITH USER_MODE ORDER BY Account__r.Name
            ]) {    
                // this product not exist yet so add it, product -> account name
                if (!namesByProduct.containsKey(link.Product__c)) {
                    namesByProduct.put(link.Product__c, new List<String>());
                }
                // this product already exists by someone else, so just get the product and append a new account
                namesByProduct.get(link.Product__c).add(link.Account__r.Name);
            }
            List<InventoryRow> rows = new List<InventoryRow>();
            for (Product2 product : products) {
                InventoryRow row = new InventoryRow();
                row.id = product.Id;
                row.name = product.Name;
                row.productCode = product.ProductCode;
                row.family = product.Family;
                row.stockQuantity = product.Stock_Quantity__c;
                List<String> names = namesByProduct.get(product.Id);
                row.accountNames = names == null ? '' : String.join(names, ', ');
                rows.add(row);
            }
            return rows;
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    @AuraEnabled
    public static Decimal getPrice(Id productId, Id accountId){
        if (productId == null || accountId == null) {
            throw new AuraHandledException('Select an account and product.');
        }
        requireAccessibleAccount(accountId);
        // A product must be assigned to the account before its price can be used.
        List<Account_Product__c> links = [
            SELECT Id FROM Account_Product__c
            WHERE Account__c = :accountId AND Product__c = :productId
            WITH USER_MODE LIMIT 1
        ];
        if (links.isEmpty()) {
            throw new AuraHandledException('This product is not available for the selected account.');
        }
        // Use the active standard price book, matching the price used by createOrder.
        List<PricebookEntry> entries = [
            SELECT UnitPrice FROM PricebookEntry
            WHERE Product2Id = :productId AND IsActive = true AND Product2.IsActive = true
                AND Pricebook2.IsStandard = true AND Pricebook2.IsActive = true
            WITH USER_MODE LIMIT 2
        ];
        if (entries.isEmpty()) {
            throw new AuraHandledException('An active standard price is missing for this product.');
        }
        // Multiple standard entries can represent currencies; don't pick one silently.
        if (entries.size() > 1) {
            throw new AuraHandledException('Multiple standard prices exist for this product; select a currency before ordering.');
        }
        return entries[0].UnitPrice;
    }

    @AuraEnabled(cacheable=true)
    public static List<Account> getAccounts(){
        try {
            return [SELECT Id, Name FROM Account WITH USER_MODE ORDER BY Name];
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    @AuraEnabled
    public static Id createProduct(
        String name, String description, String productCode, String family, Integer stockQuantity,
        Decimal price, List<Id> accountIds
    ){
        // Validate the form data again on the server; browser validation can be bypassed.
        if (String.isBlank(name) || stockQuantity == null || stockQuantity < 0 ||
            price == null || price < 0 || accountIds == null || accountIds.isEmpty()) {
            throw new AuraHandledException('Enter a name, non-negative stock and price, and select at least one account.');
        }
        // A set detects duplicate accounts, and user mode checks access to every account.
        Set<Id> selectedAccounts = new Set<Id>();
        for (Id accountId : accountIds) {
            if (accountId == null || !selectedAccounts.add(accountId)) {
                throw new AuraHandledException('Select each account only once.');
            }
        }
        if ([SELECT COUNT() FROM Account WHERE Id IN :selectedAccounts WITH USER_MODE] != selectedAccounts.size()) {
            throw new AuraHandledException('One or more selected accounts are not accessible.');
        }
        // An active standard price book is required before creating a price entry.
        List<Pricebook2> standardBooks = [
            SELECT Id FROM Pricebook2 WHERE IsStandard = true AND IsActive = true
            WITH USER_MODE LIMIT 1
        ];
        if (standardBooks.isEmpty()) {
            throw new AuraHandledException('The active standard price book is not available.');
        }

        // Create the global product and its standard unit price in the same transaction.
        Product2 product = new Product2(
            Name = name.trim(), Description = description, ProductCode = productCode,
            Family = String.isBlank(family) ? null : family, Stock_Quantity__c = stockQuantity, IsActive = true
        );
        insert as user product;
        insert as user new PricebookEntry(
            Pricebook2Id = standardBooks[0].Id, Product2Id = product.Id,
            UnitPrice = price, IsActive = true
        );

        // Each link makes this product available to one of the selected accounts.
        List<Account_Product__c> links = new List<Account_Product__c>();
        for (Id accountId : accountIds) {
            Account_Product__c link = new Account_Product__c(Account__c = accountId, Product__c = product.Id);
            // Text-based record names need a value; auto-number names are generated.
            if (!Account_Product__c.Name.getDescribe().isAutoNumber()) {
                link.Name = product.Name;
            }
            links.add(link);
        }
        // If any insert fails, Salesforce rolls back the product, price, and links together.
        insert as user links;
        return product.Id;
    }

    private static void requireAccessibleAccount(Id accountId) {
        // Shared by product-list and price queries to reject inaccessible accounts.
        if (accountId == null || [SELECT COUNT() FROM Account WHERE Id = :accountId WITH USER_MODE] == 0) {
            throw new AuraHandledException('The selected account is not accessible.');
        }
    }
}