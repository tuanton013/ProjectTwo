public class CartLineInput {
    @AuraEnabled public Id productId { get; set; }
    @AuraEnabled public String name { get; set; }
    @AuraEnabled public Integer quantity { get; set; }
    @AuraEnabled public Decimal price { get; set; }
}