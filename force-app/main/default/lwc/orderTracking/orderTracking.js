import { LightningElement, wire } from 'lwc';
import getCustomerOrders from '@salesforce/apex/CustomerOrderController.getCustomerOrders';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

const COLUMNS = [
    { label: 'Order #', fieldName: 'orderNumber' },
    { label: 'Customer', fieldName: 'customerName' },
    { label: 'Total Price', fieldName: 'totalPrice', type: 'currency', cellAttributes: { alignment: 'left' } },
    { label: 'Total Items', fieldName: 'totalItems', type: 'number', cellAttributes: { alignment: 'left' } },
    {
        label: 'Created Date', fieldName: 'createdDate', type: 'date',
        typeAttributes: { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }
    },
    { label: 'Status', fieldName: 'status' },
    {
        type: 'button',
        typeAttributes: { label: 'Edit', name: 'edit', disabled: { fieldName: 'editDisabled' } }
    }
];

export default class OrderTracking extends LightningElement {
    columns = COLUMNS;
    searchTerm = '';
    customerOrders = [];
    customerError;
    isLoadingCustomerOrders = true;
    customerOrdersResult;
    editOrderId;

    @wire(getCustomerOrders)
    wiredCustomerOrders(result) {
        // Save the wire result so the table can be refreshed after an edit.
        this.customerOrdersResult = result;
        const { data, error } = result;
        if (data) {
            // Normalize the Apex row names for the customer-only datatable.
            this.customerOrders = data.map(order => ({
                id: order.id,
                orderNumber: order.OrderNumber,
                customerName: order.CustomerName,
                totalPrice: order.TotalPrice,
                totalItems: order.TotalItems,
                createdDate: order.createdDate,
                status: order.Status,
                editDisabled: !order.canEdit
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

    handleRowAction(event) {
        if (event.detail.action.name === 'edit' && !event.detail.row.editDisabled) {
            this.editOrderId = event.detail.row.id;
        }
    }

    handleEditorClose() {
        this.editOrderId = undefined;
    }

    async handleOrderSaved() {
        this.editOrderId = undefined;
        this.dispatchEvent(new ShowToastEvent({
            title: 'Order updated', message: 'The customer order was updated.', variant: 'success'
        }));
        try {
            await refreshApex(this.customerOrdersResult);
        } catch (error) {
            this.dispatchEvent(new ShowToastEvent({
                title: 'Unable to refresh orders',
                message: error.body?.message || error.message || 'An unexpected error occurred.',
                variant: 'error'
            }));
        }
    }
}
