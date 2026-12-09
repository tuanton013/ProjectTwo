public with sharing class ProductController {

    @AuraEnabled(cacheable=true)
    public static List<Product2> getProducts(){
        try {
            return [SELECT Id, Name, ProductCode, Family, Description, Stock_Quantity__c FROM Product2];
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    @AuraEnabled
    public static List<Product2> getlowStockProducts(){
        try {
            return [SELECT Id, Name, ProductCode, Family, Description, Stock_Quantity__c FROM Product2 WHERE Stock_Quantity__c < 5];
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    @AuraEnabled
    public static int getPrice(Id productId){
        try {
            PriceBookEntry pbe = [SELECT UnitPrice FROM PriceBookEntry WHERE Product2Id = :productId LIMIT 1];
            return pbe.UnitPrice != null ? (Integer)pbe.UnitPrice : 0;
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }
}
