import { LightningElement, wire } from 'lwc';
import getOrders from '@salesforce/apex/OrderController.getOrders';

const COLUMNS = [
    { label: 'Order #', fieldName: 'orderNumber' },
    { label: 'Account', fieldName: 'accountName' },
    { label: 'Total Price', fieldName: 'totalPrice', type: 'currency', cellAttributes: { alignment: 'left' } },
    { label: 'Total Items', fieldName: 'totalItems', type: 'number', cellAttributes: { alignment: 'left' } },
    {
        label: 'Created Date', fieldName: 'createdDate', type: 'date',
        typeAttributes: { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }
    },
    { label: 'Status', fieldName: 'status' }
];

export default class OrderTracking extends LightningElement {
    columns = COLUMNS;
    searchTerm = '';
    orders = [];
    errorMessage;

    @wire(getOrders)
    wiredOrders({ error, data }) {
        if (data) {
            this.orders = data;
            this.errorMessage = undefined;
        } else if (error) {
            this.orders = [];
            this.errorMessage = error.body?.message || error.message || 'Unable to load orders.';
        }
    }

    get filteredOrders() {
        const search = this.searchTerm.toLowerCase();
        return this.orders.filter(order =>
            order.orderNumber.toLowerCase().includes(search) ||
            (order.accountName || '').toLowerCase().includes(search)
        );
    }

    get hasNoOrders() {
        return !this.errorMessage && this.filteredOrders.length === 0;
    }

    handleSearchTermChange(event) {
        this.searchTerm = event.target.value;
    }
}
