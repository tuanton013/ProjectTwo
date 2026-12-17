public without sharing class CustomerOrderItemCounts {
    // Count all items without exposing hidden records, so editing never silently drops them.
    public static Map<Id, Integer> countForOrders(Set<Id> orderIds) {
        Map<Id, Integer> counts = new Map<Id, Integer>();
        for (AggregateResult result : [
            SELECT Customer_Order__c orderId, COUNT(Id) itemCount
            FROM Customer_Order_Item__c WHERE Customer_Order__c IN :orderIds
            GROUP BY Customer_Order__c
        ]) {
            counts.put((Id) result.get('orderId'), (Integer) result.get('itemCount'));
        }
        return counts;
    }
}
