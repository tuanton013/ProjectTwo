public with sharing class CustomerController {
    @AuraEnabled(cacheable=true)
    public static List<Customer__c> getCustomers() {
        return [
            SELECT Id, Name, Email__c, Gender__c, Phone__c, Status__c
            FROM Customer__c
            WITH USER_MODE
            ORDER BY Name, Id
        ];
    }
}
