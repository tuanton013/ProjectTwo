import { createElement } from 'lwc';
import OrderTracking from 'c/orderTracking';
import getOrders from '@salesforce/apex/OrderController.getOrders';
import getCustomerOrders from '@salesforce/apex/CustomerOrderController.getCustomerOrders';

jest.mock('@salesforce/apex/OrderController.getOrders', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/CustomerOrderController.getCustomerOrders', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

const accountOrder = {
    id: 'a1', orderNumber: 'A-1', accountName: 'Employee', totalPrice: 10,
    totalItems: 1, createdDate: '2026-01-01T10:00:00.000Z', status: 'Draft'
};
const customerOrder = {
    id: 'c1', OrderNumber: 'C-1', CustomerName: 'Alex', TotalPrice: 20,
    TotalItems: 2, createdDate: '2026-01-02T10:00:00.000Z', Status: 'New'
};

describe('c-order-tracking', () => {
    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it('combines both order types, newest first, with separate account and customer columns', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getOrders.emit([accountOrder]);
        getCustomerOrders.emit([customerOrder]);
        await Promise.resolve();
        const table = element.shadowRoot.querySelector('lightning-datatable');
        expect(table.columns.map(column => column.fieldName)).toContain('accountName');
        expect(table.columns.map(column => column.fieldName)).toContain('customerName');
        expect(table.data).toEqual([
            {
                id: 'c1', orderNumber: 'C-1', customerName: 'Alex', totalPrice: 20,
                totalItems: 2, createdDate: customerOrder.createdDate, status: 'New'
            },
            accountOrder
        ]);
    });

    it('searches both account and customer names', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getOrders.emit([accountOrder]);
        getCustomerOrders.emit([customerOrder]);
        await Promise.resolve();
        const search = element.shadowRoot.querySelector('lightning-input');
        const table = element.shadowRoot.querySelector('lightning-datatable');
        search.value = 'alex';
        search.dispatchEvent(new CustomEvent('change'));
        await Promise.resolve();
        expect(table.data.map(order => order.id)).toEqual(['c1']);
        search.value = 'employee';
        search.dispatchEvent(new CustomEvent('change'));
        await Promise.resolve();
        expect(table.data.map(order => order.id)).toEqual(['a1']);
    });

    it('shows a source error while retaining results from the other source', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getOrders.emit([accountOrder]);
        getCustomerOrders.error({ message: 'Access denied' });
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('lightning-datatable').data).toEqual([accountOrder]);
        expect(element.shadowRoot.textContent).toContain('Customer orders: Access denied');
        expect(element.shadowRoot.textContent).not.toContain('No orders found.');
    });

    it('waits for both sources before showing the empty state', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getOrders.emit([]);
        await Promise.resolve();
        expect(element.shadowRoot.textContent).not.toContain('No orders found.');
        getCustomerOrders.emit([]);
        await Promise.resolve();
        expect(element.shadowRoot.textContent).toContain('No orders found.');
    });

    it('warns when a customer order total is unavailable', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getOrders.emit([]);
        getCustomerOrders.emit([{ ...customerOrder, TotalPrice: null }]);
        await Promise.resolve();
        expect(element.shadowRoot.textContent).toContain('Some customer totals are unavailable.');
    });
});
