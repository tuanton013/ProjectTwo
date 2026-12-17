import { LightningElement, api, wire } from 'lwc';
import getStockOrders from '@salesforce/apex/OrderController.getStockOrders';
import receiveStockOrder from '@salesforce/apex/OrderController.receiveStockOrder';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

const COLUMNS = [
    { label: 'Order #', fieldName: 'orderNumber' },
    { label: 'Account', fieldName: 'accountName' },
    { label: 'Total Price', fieldName: 'totalPrice', type: 'currency' },
    { label: 'Created Date', fieldName: 'createdDate', type: 'date' },
    { label: 'Stock Received', fieldName: 'received', type: 'boolean' },
    {
        type: 'button',
        typeAttributes: { label: 'Receive stock', name: 'receive', disabled: { fieldName: 'receiveDisabled' } }
    },
    {
        type: 'button',
        typeAttributes: { label: 'Edit', name: 'edit', disabled: { fieldName: 'editDisabled' } }
    }
];

export default class AccountStockOrder extends LightningElement {
    columns = COLUMNS;
    stockOrders = [];
    stockOrdersError;
    stockOrdersResult;
    isReceivingStock = false;
    isLoading = true;
    editOrderId;

    @wire(getStockOrders)
    wiredStockOrders(result) {
        this.stockOrdersResult = result;
        if (result.data) {
            this.stockOrders = result.data;
            this.stockOrdersError = undefined;
            this.isLoading = false;
        } else if (result.error) {
            this.stockOrders = [];
            this.stockOrdersError = result.error.body?.message || result.error.message || 'Unable to load stock orders.';
            this.isLoading = false;
        }
    }

    get hasNoStockOrders() {
        return !this.isLoading && !this.stockOrdersError && this.stockOrders.length === 0;
    }

    get displayedStockOrders() {
        return this.stockOrders.map(order => ({
            ...order,
            receiveDisabled: order.received || this.isReceivingStock || Boolean(this.editOrderId),
            editDisabled: !order.canEdit || this.isReceivingStock
        }));
    }

    @api
    async refresh() {
        // A refresh failure must not make a successful order or receipt look like it failed.
        try {
            await refreshApex(this.stockOrdersResult);
        } catch (error) {
            this.showError('Unable to refresh stock orders', error);
        }
    }

    async handleStockOrderAction(event) {
        // The edit action opens the shared editor; receipt continues to use the existing flow.
        if (event.detail.action.name === 'edit') {
            if (!event.detail.row.editDisabled && !this.isReceivingStock) {
                this.editOrderId = event.detail.row.id;
            }
            return;
        }
        if (event.detail.action.name !== 'receive' || event.detail.row.received || this.isReceivingStock) {
            return;
        }
        this.isReceivingStock = true;
        try {
            await receiveStockOrder({ orderId: event.detail.row.id });
            this.dispatchEvent(new ShowToastEvent({
                title: 'Stock received',
                message: 'The order quantities were added to shared stock.',
                variant: 'success'
            }));
            await this.refresh();
            // Notify an embedding product component to reload its stock display.
            this.dispatchEvent(new CustomEvent('stockreceived'));
        } catch (error) {
            this.showError('Unable to receive stock', error);
        } finally {
            this.isReceivingStock = false;
        }
    }

    handleEditorClose() {
        this.editOrderId = undefined;
    }

    async handleOrderSaved() {
        this.editOrderId = undefined;
        this.dispatchEvent(new ShowToastEvent({
            title: 'Order updated', message: 'The stock order was updated.', variant: 'success'
        }));
        await this.refresh();
    }

    showError(title, error) {
        this.dispatchEvent(new ShowToastEvent({
            title,
            message: error.body?.message || error.message || 'An unexpected error occurred.',
            variant: 'error'
        }));
    }
}
