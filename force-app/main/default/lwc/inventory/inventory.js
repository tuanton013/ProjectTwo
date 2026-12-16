import { LightningElement, wire } from 'lwc';
import getInventory from '@salesforce/apex/ProductController.getInventory';

const COLUMNS = [
    { label: 'Name', fieldName: 'name' },
    { label: 'Code', fieldName: 'productCode' },
    { label: 'Family', fieldName: 'family' },
    { label: 'Stock', fieldName: 'stockQuantity', type: 'number', cellAttributes: { alignment: 'left' } },
    { label: 'Account', fieldName: 'accountNames' },
];

export default class Inventory extends LightningElement {
    columns = COLUMNS;
    searchTerm = '';
    products = [];
    errorMessage;
    isLoading = true;

    @wire(getInventory)
    wiredProducts({ error, data }) {
        if (data) {
            this.products = data;
            this.errorMessage = undefined;
            this.isLoading = false;
        } else if (error) {
            this.products = [];
            this.errorMessage = error.body?.message || error.message || 'Unable to load inventory.';
            this.isLoading = false;
        }
    }

    get filteredProducts() {
        const search = this.searchTerm.toLowerCase();
        return this.products.filter(product => product.name.toLowerCase().includes(search));
    }

    get hasNoProducts() {
        return !this.isLoading && !this.errorMessage && this.filteredProducts.length === 0;
    }

    handleSearchTermChange(event) {
        this.searchTerm = event.target.value;
    }
}