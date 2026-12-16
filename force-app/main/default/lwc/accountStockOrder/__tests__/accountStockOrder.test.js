import { createElement } from 'lwc';
import AccountStockOrder from 'c/accountStockOrder';
import getStockOrders from '@salesforce/apex/OrderController.getStockOrders';
import receiveStockOrder from '@salesforce/apex/OrderController.receiveStockOrder';
import { refreshApex } from '@salesforce/apex';

jest.mock('@salesforce/apex/OrderController.getStockOrders', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/OrderController.receiveStockOrder', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn() }), { virtual: true });

describe('c-account-stock-order', () => {
    beforeEach(() => {
        receiveStockOrder.mockReset();
        refreshApex.mockReset().mockResolvedValue();
    });

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it('receives an order, refreshes the list, and notifies its parent', async () => {
        receiveStockOrder.mockResolvedValue();
        const element = createElement('c-account-stock-order', { is: AccountStockOrder });
        const onReceived = jest.fn();
        element.addEventListener('stockreceived', onReceived);
        document.body.appendChild(element);
        getStockOrders.emit([{ id: 'order-1', received: false }, { id: 'order-2', received: true }]);
        await Promise.resolve();
        const table = element.shadowRoot.querySelector('lightning-datatable');
        expect(table.data.map(order => order.receiveDisabled)).toEqual([false, true]);
        table.dispatchEvent(new CustomEvent('rowaction', {
            detail: { action: { name: 'receive' }, row: table.data[0] }
        }));
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        expect(receiveStockOrder).toHaveBeenCalledWith({ orderId: 'order-1' });
        expect(refreshApex).toHaveBeenCalled();
        expect(onReceived).toHaveBeenCalledTimes(1);
    });

    it('surfaces receipt errors without refreshing or notifying the parent', async () => {
        receiveStockOrder.mockRejectedValue({ body: { message: 'Already received' } });
        const element = createElement('c-account-stock-order', { is: AccountStockOrder });
        const onToast = jest.fn();
        const onReceived = jest.fn();
        element.addEventListener('lightning__showtoast', onToast);
        element.addEventListener('stockreceived', onReceived);
        document.body.appendChild(element);
        getStockOrders.emit([{ id: 'order-1', received: false }]);
        await Promise.resolve();
        const table = element.shadowRoot.querySelector('lightning-datatable');
        table.dispatchEvent(new CustomEvent('rowaction', {
            detail: { action: { name: 'receive' }, row: table.data[0] }
        }));
        await Promise.resolve();
        await Promise.resolve();
        expect(onToast.mock.calls[0][0].detail.message).toBe('Already received');
        expect(refreshApex).not.toHaveBeenCalled();
        expect(onReceived).not.toHaveBeenCalled();
    });

    it('displays errors loading stock orders', async () => {
        const element = createElement('c-account-stock-order', { is: AccountStockOrder });
        document.body.appendChild(element);
        getStockOrders.error({ message: 'Access denied' });
        await Promise.resolve();
        expect(element.shadowRoot.textContent).toContain('Access denied');
        expect(element.shadowRoot.textContent).not.toContain('No stock orders found.');
    });

    it('waits for stock orders before showing the empty state', async () => {
        const element = createElement('c-account-stock-order', { is: AccountStockOrder });
        document.body.appendChild(element);
        expect(element.shadowRoot.querySelector('lightning-spinner')).not.toBeNull();
        expect(element.shadowRoot.textContent).not.toContain('No stock orders found.');
        getStockOrders.emit([]);
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('lightning-spinner')).toBeNull();
        expect(element.shadowRoot.textContent).toContain('No stock orders found.');
    });
});
