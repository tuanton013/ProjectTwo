public class OrderEditorData {
    // Both order types return the same editable lines and product choices to the LWC.
    @AuraEnabled public List<CartLineInput> lines { get; set; }
    @AuraEnabled public List<Product2> products { get; set; }
}
