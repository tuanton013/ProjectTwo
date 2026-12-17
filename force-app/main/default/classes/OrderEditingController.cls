public with sharing class OrderEditingController {
    @AuraEnabled
    public static OrderEditorData getOrderForEdit(Id orderId, String orderType) {
        OrderEditorData data = new OrderEditorData();
        if (orderType == 'customer') {
            // Check the creator and stock marker before revealing editable order items.
            requireCustomerOrder(orderId, false);
            data.lines = customerLines(getCustomerItems(orderId));
            data.products = CustomerOrderController.getProducts();
        } else if (orderType == 'account') {
            Order order = requireStockOrder(orderId, false);
            data.lines = stockLines(getStockItems(orderId));
            data.products = ProductController.getProducts(order.AccountId);
        } else {
            throw new AuraHandledException('Select a valid order type.');
        }
        return data;
    }

    @AuraEnabled
    public static void saveOrder(
        Id orderId, String orderType, List<CartLineInput> originalItems, List<CartLineInput> cartItems
    ) {
        // Validate both snapshots; an empty cart is allowed, but duplicate products are not.
        Map<Id, CartLineInput> original = validateLines(originalItems);
        Map<Id, CartLineInput> requested = validateLines(cartItems);
        if (orderType == 'customer') {
            // Lock the header to serialize edits of the same order.
            requireCustomerOrder(orderId, true);
            List<Customer_Order_Item__c> existing = getCustomerItems(orderId);
            assertUnchanged(original, customerLines(existing));
            saveCustomerItems(orderId, existing, requested);
        } else if (orderType == 'account') {
            // The same header lock is used by receipt, so receiving and editing cannot race.
            Order order = requireStockOrder(orderId, true);
            List<OrderItem> existing = getStockItems(orderId);
            assertUnchanged(original, stockLines(existing));
            saveStockItems(order, existing, requested);
        } else {
            throw new AuraHandledException('Select a valid order type.');
        }
    }

    // Both loading and saving verify the creator; saving also locks the record.
    private static Customer_Order__c requireCustomerOrder(Id orderId, Boolean lockRecord) {
        if (orderId == null) {
            throw new AuraHandledException('Select a customer order.');
        }
        List<Customer_Order__c> orders;
        if (lockRecord) {
            orders = [SELECT Id, CreatedById, Stock_Deducted__c FROM Customer_Order__c
                WHERE Id = :orderId WITH USER_MODE FOR UPDATE];
        } else {
            orders = [SELECT Id, CreatedById, Stock_Deducted__c FROM Customer_Order__c
                WHERE Id = :orderId WITH USER_MODE];
        }
        if (orders.isEmpty() || orders[0].CreatedById != UserInfo.getUserId()) {
            throw new AuraHandledException('You can only edit customer orders you created and can access.');
        }
        if (!orders[0].Stock_Deducted__c) {
            throw new AuraHandledException('This order cannot be edited because its stock deduction is unknown.');
        }
        return orders[0];
    }

    // Received or non-draft stock orders cannot be edited through this feature.
    private static Order requireStockOrder(Id orderId, Boolean lockRecord) {
        if (orderId == null) {
            throw new AuraHandledException('Select an account stock order.');
        }
        List<Order> orders;
        if (lockRecord) {
            orders = [SELECT Id, AccountId, Pricebook2Id, CreatedById, Stock_Order__c, Stock_Received__c, StatusCode
                FROM Order WHERE Id = :orderId WITH USER_MODE FOR UPDATE];
        } else {
            orders = [SELECT Id, AccountId, Pricebook2Id, CreatedById, Stock_Order__c, Stock_Received__c, StatusCode
                FROM Order WHERE Id = :orderId WITH USER_MODE];
        }
        if (orders.isEmpty() || !orders[0].Stock_Order__c || orders[0].CreatedById != UserInfo.getUserId()) {
            throw new AuraHandledException('You can only edit stock orders you created and can access.');
        }
        if (orders[0].Stock_Received__c) {
            throw new AuraHandledException('Received stock orders cannot be edited.');
        }
        if (orders[0].StatusCode != 'Draft') {
            throw new AuraHandledException('Only draft stock orders can be edited.');
        }
        return orders[0];
    }

    private static List<Customer_Order_Item__c> getCustomerItems(Id orderId) {
        List<Customer_Order_Item__c> items = [
            SELECT Id, Product__c, Product_Name__c, Quantity__c, Unit_Price__c
            FROM Customer_Order_Item__c WHERE Customer_Order__c = :orderId WITH USER_MODE
        ];
        // Customer items have independent sharing; partial visibility must never cause partial stock updates.
        Map<Id, Integer> counts = CustomerOrderItemCounts.countForOrders(new Set<Id>{ orderId });
        Integer total = counts.containsKey(orderId) ? counts.get(orderId) : 0;
        if (items.size() != total) {
            throw new AuraHandledException('You must have access to every item on this order to edit it.');
        }
        return items;
    }

    private static List<OrderItem> getStockItems(Id orderId) {
        return [
            SELECT Id, PricebookEntryId, PricebookEntry.Product2Id, PricebookEntry.Product2.Name, Quantity, UnitPrice
            FROM OrderItem WHERE OrderId = :orderId WITH USER_MODE
        ];
    }

    // The editor requires valid whole quantities and an existing saved price.
    private static CartLineInput makeLine(Id productId, String name, Decimal quantity, Decimal price) {
        if (productId == null || quantity == null || quantity <= 0 || quantity > 999999999 ||
            quantity != quantity.setScale(0) || price == null) {
            throw new AuraHandledException('An existing order item has an invalid product, quantity, or price.');
        }
        CartLineInput line = new CartLineInput();
        line.productId = productId;
        line.name = name;
        line.quantity = quantity.intValue();
        line.price = price;
        return line;
    }

    private static List<CartLineInput> customerLines(List<Customer_Order_Item__c> items) {
        List<CartLineInput> lines = new List<CartLineInput>();
        for (Customer_Order_Item__c item : items) {
            lines.add(makeLine(item.Product__c, item.Product_Name__c, item.Quantity__c, item.Unit_Price__c));
        }
        // The editor identifies items by product, so ambiguous duplicate lines are rejected.
        validateLines(lines);
        return lines;
    }

    private static List<CartLineInput> stockLines(List<OrderItem> items) {
        List<CartLineInput> lines = new List<CartLineInput>();
        for (OrderItem item : items) {
            lines.add(makeLine(item.PricebookEntry.Product2Id, item.PricebookEntry.Product2.Name, item.Quantity, item.UnitPrice));
        }
        validateLines(lines);
        return lines;
    }

    private static Map<Id, CartLineInput> validateLines(List<CartLineInput> lines) {
        if (lines == null) {
            throw new AuraHandledException('The order items are missing.');
        }
        Map<Id, CartLineInput> byProduct = new Map<Id, CartLineInput>();
        for (CartLineInput line : lines) {
            if (line == null || line.productId == null || line.quantity == null ||
                line.quantity <= 0 || line.quantity > 999999999 || byProduct.containsKey(line.productId)) {
                throw new AuraHandledException('Each item needs a unique product and a valid positive quantity.');
            }
            byProduct.put(line.productId, line);
        }
        return byProduct;
    }

    private static void assertUnchanged(Map<Id, CartLineInput> original, List<CartLineInput> currentLines) {
        // Do not overwrite another edit made after this editor was opened.
        Map<Id, CartLineInput> current = validateLines(currentLines);
        if (original.size() != current.size()) {
            throw new AuraHandledException('This order changed. Close the editor and reopen it.');
        }
        for (Id productId : current.keySet()) {
            if (!original.containsKey(productId) || original.get(productId).quantity != current.get(productId).quantity ||
                original.get(productId).price != current.get(productId).price) {
                throw new AuraHandledException('This order changed. Close the editor and reopen it.');
            }
        }
    }

    private static void saveCustomerItems(
        Id orderId, List<Customer_Order_Item__c> existing, Map<Id, CartLineInput> requested
    ) {
        Map<Id, Customer_Order_Item__c> oldItems = new Map<Id, Customer_Order_Item__c>();
        for (Customer_Order_Item__c item : existing) {
            oldItems.put(item.Product__c, item);
        }
        Set<Id> newProducts = new Set<Id>();
        newProducts.addAll(requested.keySet());
        newProducts.removeAll(oldItems.keySet());
        Map<Id, PricebookEntry> prices = CustomerOrderController.getStandardPrices(newProducts);
        if (prices.size() != newProducts.size()) {
            throw new AuraHandledException('An active standard price is missing for a new product.');
        }

        // Only the difference between old and new quantities affects shared stock.
        Map<Id, Decimal> deltas = new Map<Id, Decimal>();
        Set<Id> allProducts = new Set<Id>();
        allProducts.addAll(oldItems.keySet());
        allProducts.addAll(requested.keySet());
        for (Id productId : allProducts) {
            Decimal oldQuantity = oldItems.containsKey(productId) ? oldItems.get(productId).Quantity__c : 0;
            Decimal newQuantity = requested.containsKey(productId) ? requested.get(productId).quantity : 0;
            if (newQuantity != oldQuantity) {
                deltas.put(productId, newQuantity - oldQuantity);
            }
        }
        List<Product2> products = new List<Product2>();
        List<Product2> stockUpdates = new List<Product2>();
        if (!deltas.isEmpty()) {
            products = [SELECT Id, Name, Stock_Quantity__c FROM Product2
                WHERE Id IN :deltas.keySet() WITH USER_MODE FOR UPDATE];
            if (products.size() != deltas.size()) {
                throw new AuraHandledException('One or more order products are not accessible.');
            }
            for (Product2 product : products) {
                if (product.Stock_Quantity__c == null) {
                    throw new AuraHandledException('Stock quantity is missing for ' + product.Name + '.');
                }
                if (deltas.get(product.Id) > 0 && product.Stock_Quantity__c < deltas.get(product.Id)) {
                    throw new AuraHandledException('Insufficient stock for ' + product.Name + '.');
                }
                stockUpdates.add(new Product2(
                    Id = product.Id, Stock_Quantity__c = product.Stock_Quantity__c - deltas.get(product.Id)
                ));
            }
        }

        List<Customer_Order_Item__c> toDelete = new List<Customer_Order_Item__c>();
        List<Customer_Order_Item__c> toUpdate = new List<Customer_Order_Item__c>();
        List<Customer_Order_Item__c> toInsert = new List<Customer_Order_Item__c>();
        for (Customer_Order_Item__c item : existing) {
            if (!requested.containsKey(item.Product__c)) {
                toDelete.add(item);
            } else if (item.Quantity__c != requested.get(item.Product__c).quantity) {
                toUpdate.add(new Customer_Order_Item__c(
                    Id = item.Id, Quantity__c = requested.get(item.Product__c).quantity
                ));
            }
        }
        for (Id productId : newProducts) {
            String name = prices.get(productId).Product2.Name;
            toInsert.add(new Customer_Order_Item__c(
                Customer_Order__c = orderId, Product__c = productId,
                Name = name.substring(0, Math.min(80, name.length())), Product_Name__c = name,
                Quantity__c = requested.get(productId).quantity, Unit_Price__c = prices.get(productId).UnitPrice
            ));
        }
        // User-mode DML enforces permissions; all changes roll back together on failure.
        if (!toDelete.isEmpty()) { delete as user toDelete; }
        if (!toUpdate.isEmpty()) { update as user toUpdate; }
        if (!toInsert.isEmpty()) { insert as user toInsert; }
        if (!stockUpdates.isEmpty()) { update as user stockUpdates; }
    }

    // Preserve existing item prices; new lines must be available to the account.
    private static void saveStockItems(Order order, List<OrderItem> existing, Map<Id, CartLineInput> requested) {
        Map<Id, OrderItem> oldItems = new Map<Id, OrderItem>();
        for (OrderItem item : existing) {
            oldItems.put(item.PricebookEntry.Product2Id, item);
        }
        Set<Id> newProducts = new Set<Id>();
        newProducts.addAll(requested.keySet());
        newProducts.removeAll(oldItems.keySet());
        Set<Id> linked = new Set<Id>();
        for (Account_Product__c link : [
            SELECT Product__c FROM Account_Product__c
            WHERE Account__c = :order.AccountId AND Product__c IN :newProducts WITH USER_MODE
        ]) {
            linked.add(link.Product__c);
        }
        if (linked.size() != newProducts.size()) {
            throw new AuraHandledException('A new product is not available for this account.');
        }
        Map<Id, PricebookEntry> prices = CustomerOrderController.getStandardPrices(newProducts);
        if (prices.size() != newProducts.size()) {
            throw new AuraHandledException('An active standard price is missing for a new product.');
        }
        List<OrderItem> toDelete = new List<OrderItem>();
        List<OrderItem> toUpdate = new List<OrderItem>();
        List<OrderItem> toInsert = new List<OrderItem>();
        for (OrderItem item : existing) {
            Id productId = item.PricebookEntry.Product2Id;
            if (!requested.containsKey(productId)) {
                toDelete.add(item);
            } else if (item.Quantity != requested.get(productId).quantity) {
                toUpdate.add(new OrderItem(Id = item.Id, Quantity = requested.get(productId).quantity));
            }
        }
        for (Id productId : newProducts) {
            PricebookEntry entry = prices.get(productId);
            if (entry.Pricebook2Id != order.Pricebook2Id) {
                throw new AuraHandledException('The product price book does not match the order.');
            }
            toInsert.add(new OrderItem(
                OrderId = order.Id, PricebookEntryId = entry.Id,
                Quantity = requested.get(productId).quantity, UnitPrice = entry.UnitPrice
            ));
        }
        // Stock orders only affect inventory when received, not when edited.
        if (!toDelete.isEmpty()) { delete as user toDelete; }
        if (!toUpdate.isEmpty()) { update as user toUpdate; }
        if (!toInsert.isEmpty()) { insert as user toInsert; }
    }
}
