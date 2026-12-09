import { LightningElement, wire } from 'lwc';
import getProducts from '@salesforce/apex/ProductController.getProducts';

export default class ProductLWC extends LightningElement {
    @wire(getProducts) products;

    searchTerm = '';
    stockFilter = 'all';
    categoryFilter = 'all';
    cartItems = [];
    categoryOptions = [
        { label: 'All', value: 'all' },
        { label: 'Electronics', value: 'electronics' },
        { label: 'Accessories', value: 'accessories' },
        { label: 'Office', value: 'office' },
        { label: 'Audio', value: 'audio'},
        { label: 'Displays', value: 'displays' },
        { label: 'Storage', value: 'storage' }
    ];
    stockOptions = [
        { label: 'All', value: 'all' },
        { label: 'In Stock', value: 'inStock' },
        { label: 'Out of Stock', value: 'outOfStock' }
    ];

    handleSearchTermChange(event) {
        this.searchTerm = event.target.value;
    }
    
    handleStockFilterChange(event) {
        this.stockFilter = event.target.value;
    }
    handleCategoryFilterChange(event) {
        this.categoryFilter = event.target.value;
    }

    handleAddToCart(event) {
        const { productId, name, quantity } = event.detail;
        const existingItem = this.cartItems.find(item => item.productId === productId);

        // If the item already exists in the cart, update its quantity; otherwise, add it as a new item
        if (existingItem) {
            this.cartItems = this.cartItems.map(item =>
                // checking the matching id and updating the quantity, keeping other items unchanged (item)
                item.productId === productId
                    ? { ...item, quantity: item.quantity + quantity }
                    : item 
            );
        } else {
            this.cartItems = [...this.cartItems, { productId, name, quantity }];
        }
    }

    get filteredProducts(){
        const search = this.searchTerm.toLowerCase();
        return (this.products.data || []).filter(product => 
            product.Name.toLowerCase().includes(search) &&
            (this.stockFilter === 'all' || (this.stockFilter === 'inStock' && product.Stock_Quantity__c > 0) || (this.stockFilter === 'outOfStock' && product.Stock_Quantity__c === 0)) &&
            (this.categoryFilter === 'all' || product.Family?.toLowerCase() === this.categoryFilter)
        );
    }

}   