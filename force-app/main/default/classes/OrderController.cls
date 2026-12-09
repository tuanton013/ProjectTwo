public with sharing class OrderController {
    @AuraEnabled
    public static void createOrder(){
        try {
            
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }
}