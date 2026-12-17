public with sharing class AccountDirectoryController {
    @AuraEnabled(cacheable=true)
    public static List<Account> getAccounts() {
        return [
            SELECT Id, Name, Phone, Website, Type, Industry
            FROM Account
            WITH USER_MODE
            ORDER BY Name, Id
        ];
    }
}
