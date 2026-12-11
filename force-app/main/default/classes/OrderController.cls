public with sharing class OrderController {
    // Allow an LWC with access to this Apex class to call the method.
    @AuraEnabled
    public static Id createOrder(Id accountId, List<CartLineInput> cartItems){
        // An order needs a customer account and at least one cart item.
        if (accountId == null || cartItems == null || cartItems.isEmpty()) {
            throw new AuraHandledException('An account and at least one cart item are required.');
        }
        // Query in user mode so the selected account must be accessible to the caller.
        if ([SELECT COUNT() FROM Account WHERE Id = :accountId WITH USER_MODE] == 0) {
            throw new AuraHandledException('The selected account is not accessible.');
        }

        // Collect unique product IDs and reject missing products or invalid quantities.
        Set<Id> productIds = new Set<Id>();
        for (CartLineInput item : cartItems) {
            if (item == null || item.productId == null || item.quantity == null ||
                item.quantity <= 0 || !productIds.add(item.productId)) {
                throw new AuraHandledException('Each cart item must have a unique product and a positive quantity.');
            }
        }

        // Recheck account-product links on the server so the UI cannot bypass availability.
        Set<Id> availableProducts = new Set<Id>();
        for (Account_Product__c link : [
            SELECT Product__c FROM Account_Product__c
            WHERE Account__c = :accountId AND Product__c IN :productIds
            WITH USER_MODE
        ]) {
            availableProducts.add(link.Product__c);
        }
        if (availableProducts.size() != productIds.size()) {
            throw new AuraHandledException('A cart product is not available for the selected account.');
        }

        // Look up active standard prices on the server rather than trusting cart prices.
        Map<Id, PricebookEntry> entriesByProduct = new Map<Id, PricebookEntry>();
        for (PricebookEntry entry : [
            SELECT Id, Product2Id, Pricebook2Id, UnitPrice
            FROM PricebookEntry
            WHERE Product2Id IN :productIds AND IsActive = true
                AND Product2.IsActive = true AND Pricebook2.IsStandard = true
                AND Pricebook2.IsActive = true
            WITH USER_MODE
        ]) {
            // Multiple entries can indicate different currencies; don't choose one arbitrarily.
            if (entriesByProduct.containsKey(entry.Product2Id)) {
                throw new AuraHandledException('A product has multiple standard prices; select a currency before ordering.');
            }
            entriesByProduct.put(entry.Product2Id, entry);
        }
        // Every product in the cart must have a matching standard price entry.
        if (entriesByProduct.size() != productIds.size()) {
            throw new AuraHandledException('An active standard price is missing for a product.');
        }

        // Create the order header using the price book shared by the entries.
        Order newOrder = new Order(
            AccountId = accountId,
            EffectiveDate = Date.today(),
            Status = 'Draft',
            Pricebook2Id = entriesByProduct.get(cartItems[0].productId).Pricebook2Id
        );
        // User-mode DML enforces the caller's permissions.
        insert as user newOrder;

        // Create one order item per cart item using the server-side unit price.
        List<OrderItem> orderItems = new List<OrderItem>();
        for (CartLineInput item : cartItems) {
            PricebookEntry entry = entriesByProduct.get(item.productId);
            orderItems.add(new OrderItem(
                OrderId = newOrder.Id,
                PricebookEntryId = entry.Id,
                Quantity = item.quantity,
                UnitPrice = entry.UnitPrice
            ));
        }
        // Insert all lines together; an error rolls back the transaction.
        insert as user orderItems;

        // Return the new order ID to the LWC.
        return newOrder.Id;
    }

    public class OrderRow {
        @AuraEnabled public Id id;
        @AuraEnabled public String orderNumber;
        @AuraEnabled public String accountName;
        @AuraEnabled public Decimal totalPrice;
        @AuraEnabled public Decimal totalItems;
        @AuraEnabled public Datetime createdDate;
        @AuraEnabled public String status;
    }

    @AuraEnabled(cacheable=true)
    public static List<OrderRow> getOrders(){
        try {
            List<Order> orders = [
                SELECT Id, OrderNumber, Account.Name, TotalAmount, CreatedDate, Status
                FROM Order WITH USER_MODE ORDER BY CreatedDate DESC LIMIT 200
            ];
            // select id and quantity for each order item, then combine all the order that have the same id by sum the quantities together.
            Map<Id, Decimal> itemsByOrder = new Map<Id, Decimal>();
            for (AggregateResult result : [
                SELECT OrderId, SUM(Quantity) total FROM OrderItem
                WHERE OrderId IN :orders WITH USER_MODE GROUP BY OrderId
            ]) {
                itemsByOrder.put((Id) result.get('OrderId'), (Decimal) result.get('total'));
            }
            List<OrderRow> rows = new List<OrderRow>();
            for (Order ord : orders) {
                OrderRow row = new OrderRow();
                row.id = ord.Id;
                row.orderNumber = ord.OrderNumber;
                row.accountName = ord.Account.Name;
                row.totalPrice = ord.TotalAmount;
                row.totalItems = itemsByOrder.containsKey(ord.Id) ? itemsByOrder.get(ord.Id) : 0;
                row.createdDate = ord.CreatedDate;
                row.status = ord.Status;    
                rows.add(row);
            }
            return rows;
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    @AuraEnabled
    public static Id getCurrentAccountId(){
        Id currentUserId = UserInfo.getUserId();
        User currentUser = [
            SELECT Contact.AccountId
            FROM User
            WHERE Id = :currentUserId
            WITH USER_MODE
        ];

        if (currentUser.Contact == null || currentUser.Contact.AccountId == null) {
            throw new AuraHandledException('Your user is not linked to an account.');
        }

        return currentUser.Contact.AccountId;
    }
}