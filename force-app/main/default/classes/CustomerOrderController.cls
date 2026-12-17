public with sharing class CustomerOrderController {
    @AuraEnabled(cacheable=true)
    public static List<Product2> getProducts() {
        return [
            SELECT Id, Name, ProductCode, Family, Description, Stock_Quantity__c
            FROM Product2 WHERE IsActive = true WITH USER_MODE ORDER BY Name, Id
        ];
    }
    
    public class CustomerOrderRow{
        @AuraEnabled public Id id;
        @AuraEnabled public String OrderNumber;
        @AuraEnabled public String CustomerName;
        @AuraEnabled public Decimal TotalPrice;
        @AuraEnabled public Decimal TotalItems;
        @AuraEnabled public DateTime createdDate;
        @AuraEnabled public String Status;
        @AuraEnabled public Boolean canEdit;
    }

    @AuraEnabled(cacheable=true)
    public static List<CustomerOrderRow> getCustomerOrders() {
        // Implementation for fetching orders goes here
        try{
            List<Customer_Order__c> orders = [SELECT Id, Order_Number__c, Customer__r.Name, CreatedDate, Status__c, CreatedById, Stock_Deducted__c
                FROM Customer_Order__c WITH USER_MODE ORDER BY CreatedDate DESC Limit 50];

            Map<Id, Decimal> orderItemQuantities = new Map<Id, Decimal>();
            Map<Id, Decimal> orderItemTotals = new Map<Id, Decimal>();
            for (Customer_Order_Item__c item : [
                SELECT Customer_Order__c, Quantity__c, Unit_Price__c
                FROM Customer_Order_Item__c WHERE Customer_Order__c IN :orders WITH USER_MODE
            ]) {
                if (item.Quantity__c == null || item.Unit_Price__c == null) {
                    throw new AuraHandledException('An order item is missing its quantity or unit price.');
                }
                if (!orderItemQuantities.containsKey(item.Customer_Order__c)) {
                    orderItemQuantities.put(item.Customer_Order__c, 0);
                    orderItemTotals.put(item.Customer_Order__c, 0);
                }
                orderItemQuantities.put(item.Customer_Order__c, orderItemQuantities.get(item.Customer_Order__c) + item.Quantity__c);
                orderItemTotals.put(item.Customer_Order__c, orderItemTotals.get(item.Customer_Order__c) + item.Quantity__c * item.Unit_Price__c);
            }

            // Distinguish an empty order from one whose items are hidden by sharing.
            Map<Id, Integer> itemCounts = CustomerOrderItemCounts.countForOrders(new Map<Id, Customer_Order__c>(orders).keySet());
            List<CustomerOrderRow> orderRows = new List<CustomerOrderRow>();
            for (Customer_Order__c order : orders) {
                CustomerOrderRow row = new CustomerOrderRow();
                row.id = order.Id;
                row.OrderNumber = order.Order_Number__c;
                row.CustomerName = order.Customer__r.Name;
                row.TotalPrice = !itemCounts.containsKey(order.Id) ? 0 : orderItemTotals.get(order.Id);
                row.TotalItems = orderItemQuantities.containsKey(order.Id) ? orderItemQuantities.get(order.Id) : 0;
                row.createdDate = order.CreatedDate;
                row.Status = order.Status__c;
                row.canEdit = order.CreatedById == UserInfo.getUserId() && order.Stock_Deducted__c;
                orderRows.add(row);
            }
            return orderRows;
        }catch(AuraHandledException e){
            throw e;
        }catch(Exception e){
            throw new AuraHandledException('Error fetching orders: ' + e.getMessage());
        }
    }

    @AuraEnabled
    public static Decimal getPrice(Id customerId, Id productId) {
        getCustomer(customerId);
        if (productId == null) {
            throw new AuraHandledException('Select a product.');
        }
        Map<Id, PricebookEntry> prices = getStandardPrices(new Set<Id>{ productId });
        if (!prices.containsKey(productId)) {
            throw new AuraHandledException('An active standard price is missing for this product.');
        }
        return prices.get(productId).UnitPrice;
    }

    @AuraEnabled
    public static Id createOrder(Id customerId, List<CartLineInput> cartItems) {
        Customer__c customer = getCustomer(customerId);
        if (cartItems == null || cartItems.isEmpty()) {
            throw new AuraHandledException('Select at least one product.');
        }
        Set<Id> productIds = new Set<Id>();
        for (CartLineInput item : cartItems) {
            if (item == null || item.productId == null || item.quantity == null ||
                item.quantity <= 0 || item.quantity > 999999999 || !productIds.add(item.productId)) {
                throw new AuraHandledException('Each cart item must have a unique product and a valid positive quantity.');
            }
        }

        Map<Id, PricebookEntry> prices = getStandardPrices(productIds);
        if (prices.size() != productIds.size()) {
            throw new AuraHandledException('An active standard price is missing for a product.');
        }

        // Lock the stock records so simultaneous checkouts cannot sell the same units.
        Map<Id, Product2> products = new Map<Id, Product2>([
            SELECT Id, Name, Stock_Quantity__c FROM Product2
            WHERE Id IN :productIds WITH USER_MODE FOR UPDATE
        ]);
        if (products.size() != productIds.size()) {
            throw new AuraHandledException('One or more products are not accessible.');
        }
        for (CartLineInput item : cartItems) {
            Product2 product = products.get(item.productId);
            if (product.Stock_Quantity__c == null) {
                throw new AuraHandledException('Stock quantity is missing for ' + product.Name + '.');
            }
            if (product.Stock_Quantity__c < item.quantity) {
                throw new AuraHandledException('Insufficient stock for ' + product.Name + '.');
            }
            product.Stock_Quantity__c -= item.quantity;
        }

        String customerName = String.isBlank(customer.Name) ? String.valueOf(customer.Id) : customer.Name;
        String orderName = 'Order - ' + customerName;
        Customer_Order__c order = new Customer_Order__c(
            Customer__c = customerId,
            Name = orderName.substring(0, Math.min(80, orderName.length()))
        );
        insert as user order;
        List<Customer_Order_Item__c> orderItems = new List<Customer_Order_Item__c>();
        for (CartLineInput item : cartItems) {
            String productName = prices.get(item.productId).Product2.Name;
            orderItems.add(new Customer_Order_Item__c(
                Customer_Order__c = order.Id,
                Product__c = item.productId,
                Name = productName.substring(0, Math.min(80, productName.length())),
                Product_Name__c = productName,
                Quantity__c = item.quantity,
                Unit_Price__c = prices.get(item.productId).UnitPrice
            ));
        }
        insert as user orderItems;

        List<Product2> productsToUpdate = products.values();
        update as user productsToUpdate;
        // Set the read-only marker only after stock was deducted in the same transaction.
        Customer_Order__c verifiedOrder = new Customer_Order__c(Id = order.Id, Stock_Deducted__c = true);
        update as system verifiedOrder;
        return order.Id;
    }

    private static Customer__c getCustomer(Id customerId) {
        if (customerId == null) {
            throw new AuraHandledException('Select an accessible customer.');
        }
        List<Customer__c> customers = [
            SELECT Id, Name FROM Customer__c WHERE Id = :customerId WITH USER_MODE LIMIT 1
        ];
        if (customers.isEmpty()) {
            throw new AuraHandledException('Select an accessible customer.');
        }
        return customers[0];
    }

    public static Map<Id, PricebookEntry> getStandardPrices(Set<Id> productIds) {
        Map<Id, PricebookEntry> prices = new Map<Id, PricebookEntry>();
        for (PricebookEntry entry : [
            SELECT Id, Product2Id, Product2.Name, Pricebook2Id, UnitPrice
            FROM PricebookEntry
            WHERE Product2Id IN :productIds AND IsActive = true AND Product2.IsActive = true
                AND Pricebook2.IsStandard = true AND Pricebook2.IsActive = true
            WITH USER_MODE
        ]) {
            if (prices.containsKey(entry.Product2Id)) {
                throw new AuraHandledException('A product has multiple standard prices; select a currency before ordering.');
            }
            prices.put(entry.Product2Id, entry);
        }
        return prices;
    }

}
