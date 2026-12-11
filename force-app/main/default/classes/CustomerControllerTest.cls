@IsTest
private class CustomerControllerTest {
    @IsTest
    static void returnsCustomersInNameOrder() {
        insert new List<Customer__c>{
            new Customer__c(Name = 'Zebra', Email__c = 'zebra@example.com', Phone__c = '555-0101'),
            new Customer__c(Name = 'Alpha', Email__c = 'alpha@example.com', Phone__c = '555-0102')
        };

        Test.startTest();
        List<Customer__c> customers = CustomerController.getCustomers();
        Test.stopTest();

        System.assertEquals(2, customers.size());
        System.assertEquals('Alpha', customers[0].Name);
        System.assertEquals('alpha@example.com', customers[0].Email__c);
        System.assertEquals('555-0102', customers[0].Phone__c);
        System.assertEquals('Zebra', customers[1].Name);
    }
}
