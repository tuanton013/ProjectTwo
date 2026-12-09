Product Object (Product2 api): name, Product Code, Family, Description, stock quantity_c, isActice
    contains all the products

Price Book Entry Object (PricebookEntry api): price, lookup(product)
    holding price

Price Book Object (PriceBook2 api):
    acting as the folder contains all the price entry

Order Object (Order api): Order Amount, 
    acting as header of a order, showing whose the order belongs too

Order Product Object (OrderItem api): availble quantity, list price
    showing the infomation of individual item


For exampe if user purchase 2 keyboard and 1 mouse. Salesforce will create 1 record in the Order Object and two records in the Order Proudct Object
                                                    -> 1 record in order object could be order amount 25
                                                    -> 2 record in order product object:
                                                                -> 2 keyboard is 20
                                                                -> 1 mouse is 5         