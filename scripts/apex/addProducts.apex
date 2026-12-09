// 1. Get the Standard Price Book
Pricebook2 standardPB = [SELECT Id FROM Pricebook2 WHERE IsStandard = true LIMIT 1];

// 2. Define 10 Sample Products (Sufficient, Low, and Out of Stock)
List<Product2> products = new List<Product2>{
    // Sufficient Stock
    new Product2(Name = 'Wireless Ergonomic Mouse', ProductCode = 'TECH-101', Family = 'Electronics', Description = '2.4GHz wireless mouse with silent clicks', Stock_Quantity__c = 45, IsActive = true),
    new Product2(Name = 'USB-C Braided Cable (2m)', ProductCode = 'TECH-102', Family = 'Accessories', Description = '100W fast-charging nylon braided cable', Stock_Quantity__c = 120, IsActive = true),
    new Product2(Name = 'Laptop Cooling Stand', ProductCode = 'OFF-201', Family = 'Office', Description = 'Adjustable aluminum laptop riser', Stock_Quantity__c = 30, IsActive = true),
    new Product2(Name = 'HD Webcam 1080p', ProductCode = 'TECH-103', Family = 'Electronics', Description = 'Full HD webcam with built-in dual mic', Stock_Quantity__c = 25, IsActive = true),

    // Low Stock (1 - 5 units)
    new Product2(Name = 'Mechanical Keyboard RGB', ProductCode = 'TECH-104', Family = 'Electronics', Description = 'Tactile brown switches with customizable RGB', Stock_Quantity__c = 3, IsActive = true),
    new Product2(Name = 'Noise-Canceling Headphones', ProductCode = 'AUD-301', Family = 'Audio', Description = 'Over-ear wireless ANC headphones', Stock_Quantity__c = 2, IsActive = true),
    new Product2(Name = '27-Inch 4K Monitor', ProductCode = 'MON-401', Family = 'Displays', Description = 'IPS UHD monitor with USB-C hub', Stock_Quantity__c = 4, IsActive = true),

    // No Stock (0 units)
    new Product2(Name = 'Thunderbolt 4 Docking Station', ProductCode = 'TECH-105', Family = 'Accessories', Description = '12-in-1 dual 4K display dock', Stock_Quantity__c = 0, IsActive = true),
    new Product2(Name = 'Portable NVMe SSD 1TB', ProductCode = 'STR-501', Family = 'Storage', Description = 'High-speed external solid state drive', Stock_Quantity__c = 0, IsActive = true),
    new Product2(Name = 'Ergonomic Mesh Office Chair', ProductCode = 'OFF-202', Family = 'Office', Description = 'Lumbar support task chair', Stock_Quantity__c = 0, IsActive = true)
};

insert products;

// 3. Assign Prices in the Standard Price Book
List<Decimal> prices = new List<Decimal>{
    29.99, 14.99, 39.99, 59.99,   // Sufficient stock prices
    119.99, 199.99, 349.99,       // Low stock prices
    249.99, 109.99, 289.99        // No stock prices
};

List<PricebookEntry> pbEntries = new List<PricebookEntry>();
for (Integer i = 0; i < products.size(); i++) {
    pbEntries.add(new PricebookEntry(
        Pricebook2Id = standardPB.Id,
        Product2Id = products[i].Id,
        UnitPrice = prices[i],
        IsActive = true
    ));
}

insert pbEntries;
