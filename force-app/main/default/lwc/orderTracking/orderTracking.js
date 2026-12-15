import { LightningElement, wire } from 'lwc';
import getCustomerOrders from '@salesforce/apex/CustomerOrderController.getCustomerOrders';

const COLUMNS = [
    { label: 'Order #', fieldName: 'orderNumber' },
    { label: 'Customer', fieldName: 'customerName' },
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
    customerOrders = [];
    customerError;
    isLoadingCustomerOrders = true;

    @wire(getCustomerOrders)
    wiredCustomerOrders({ data, error }) {
        if (data) {
            // Normalize the Apex row names for the customer-only datatable.
            this.customerOrders = data.map(order => ({
                id: order.id,
                orderNumber: order.OrderNumber,
                customerName: order.CustomerName,
                totalPrice: order.TotalPrice,
                totalItems: order.TotalItems,
                createdDate: order.createdDate,
                status: order.Status
            }));
            this.customerError = undefined;
            this.isLoadingCustomerOrders = false;
        } else if (error) {
            this.customerOrders = [];
            this.customerError = error.body?.message || error.message || 'Unable to load customer orders.';
            this.isLoadingCustomerOrders = false;
        }
    }

    get filteredOrders() {
        const search = this.searchTerm.trim().toLowerCase();
        return this.customerOrders.filter(order =>
            (order.orderNumber || '').toLowerCase().includes(search) ||
            (order.customerName || '').toLowerCase().includes(search)
        ).sort((a, b) => new Date(b.createdDate).getTime() - new Date(a.createdDate).getTime());
    }

    get isLoading() {
        return this.isLoadingCustomerOrders;
    }

    get hasNoOrders() {
        return !this.isLoading && !this.customerError && this.filteredOrders.length === 0;
    }

    get hasUnavailableCustomerTotals() {
        return this.customerOrders.some(order => order.totalPrice == null);
    }

    handleSearchTermChange(event) {
        this.searchTerm = event.target.value;
    }
}
