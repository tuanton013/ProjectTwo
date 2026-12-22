import { createElement } from '@lwc/engine-dom';
import OrderTracking from 'c/orderTracking';
import getCustomerOrders from '@salesforce/apex/CustomerOrderController.getCustomerOrders';

jest.mock('@salesforce/apex/CustomerOrderController.getCustomerOrders', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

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

    it('shows only customer order columns and sorts customer orders newest first', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getCustomerOrders.emit([
            { ...customerOrder, id: 'c2', createdDate: '2026-01-01T10:00:00.000Z' },
            customerOrder
        ]);
        await Promise.resolve();
        const table = element.shadowRoot.querySelector('lightning-datatable');
        expect(table.columns.map(column => column.fieldName)).not.toContain('accountName');
        expect(table.columns.map(column => column.fieldName)).toContain('customerName');
        expect(table.data.map(order => order.id)).toEqual(['c1', 'c2']);
        expect(table.data[0].customerName).toBe('Alex');
    });

    it('searches by customer name and order number', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getCustomerOrders.emit([customerOrder]);
        await Promise.resolve();
        const search = element.shadowRoot.querySelector('lightning-input');
        const table = element.shadowRoot.querySelector('lightning-datatable');
        search.value = 'alex';
        search.dispatchEvent(new CustomEvent('change'));
        await Promise.resolve();
        expect(table.data).toHaveLength(1);
        search.value = 'C-1';
        search.dispatchEvent(new CustomEvent('change'));
        await Promise.resolve();
        expect(table.data).toHaveLength(1);
        search.value = 'other';
        search.dispatchEvent(new CustomEvent('change'));
        await Promise.resolve();
        expect(table.data).toHaveLength(0);
    });

    it('surfaces errors without showing the empty state', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getCustomerOrders.error({ message: 'Access denied' });
        await Promise.resolve();
        expect(element.shadowRoot.textContent).toContain('Customer orders: Access denied');
        expect(element.shadowRoot.textContent).not.toContain('No orders found.');
    });

    it('waits for customer orders before showing the empty state', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        expect(element.shadowRoot.textContent).not.toContain('No orders found.');
        getCustomerOrders.emit([]);
        await Promise.resolve();
        expect(element.shadowRoot.textContent).toContain('No orders found.');
    });

    it('warns when a customer order total is unavailable', async () => {
        const element = createElement('c-order-tracking', { is: OrderTracking });
        document.body.appendChild(element);
        getCustomerOrders.emit([{ ...customerOrder, TotalPrice: null }]);
        await Promise.resolve();
        expect(element.shadowRoot.textContent).toContain('Some customer totals are unavailable.');
    });
});
