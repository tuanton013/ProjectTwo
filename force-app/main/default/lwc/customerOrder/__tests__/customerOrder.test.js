import { createElement } from 'lwc';
import CustomerOrder from 'c/customerOrder';
import getCustomers from '@salesforce/apex/CustomerController.getCustomers';
import getProducts from '@salesforce/apex/CustomerOrderController.getProducts';
import getPrice from '@salesforce/apex/CustomerOrderController.getPrice';
import createOrder from '@salesforce/apex/CustomerOrderController.createOrder';
import { refreshApex } from '@salesforce/apex';

jest.mock('@salesforce/apex/CustomerController.getCustomers', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/CustomerOrderController.getProducts', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/CustomerOrderController.getPrice', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/CustomerOrderController.createOrder', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn() }), { virtual: true });

const products = [
    { Id: 'p1', Name: 'Account product' },
    { Id: 'p2', Name: 'Other product' }
];
const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
};

function selectCustomer(element, id) {
    element.shadowRoot.querySelector('lightning-combobox')
        .dispatchEvent(new CustomEvent('change', { detail: { value: id } }));
}

function addProduct(element, productId = 'p1') {
    element.shadowRoot.querySelector('c-product-card').dispatchEvent(new CustomEvent('addtocart', {
        detail: { productId, name: 'Account product', quantity: 2 }
    }));
}

describe('c-customer-order', () => {
    beforeEach(() => {
        getPrice.mockReset().mockResolvedValue(10);
        createOrder.mockReset().mockResolvedValue('order-1');
        refreshApex.mockReset().mockResolvedValue();
    });

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it('shows all products, creates an order for the selected customer, and clears the cart', async () => {
        const element = createElement('c-customer-order', { is: CustomerOrder });
        document.body.appendChild(element);
        getCustomers.emit([{ Id: 'c1', Name: 'Alex', Email__c: 'alex@example.com' }]);
        getProducts.emit(products);
        await flush();
        expect(element.shadowRoot.querySelectorAll('c-product-card')).toHaveLength(2);
        expect(element.shadowRoot.querySelector('lightning-combobox').options)
            .toEqual([{ label: 'Alex (alex@example.com)', value: 'c1' }]);
        selectCustomer(element, 'c1');
        addProduct(element);
        await flush();
        expect(getPrice).toHaveBeenCalledWith({ customerId: 'c1', productId: 'p1' });
        expect(element.shadowRoot.textContent).toContain('Account product: 2 ($20)');
        [...element.shadowRoot.querySelectorAll('lightning-button')]
            .find(button => button.label === 'Create Order').click();
        await flush();
        expect(createOrder).toHaveBeenCalledWith({
            customerId: 'c1',
            cartItems: [{ productId: 'p1', name: 'Account product', quantity: 2, price: 20 }]
        });
        expect(element.shadowRoot.querySelector('section[aria-label="Cart"]')).toBeNull();
        expect(refreshApex).toHaveBeenCalledTimes(1);
    });

    it('discards pending prices and cart items when the customer changes', async () => {
        let resolvePrice;
        getPrice.mockReturnValue(new Promise(resolve => { resolvePrice = resolve; }));
        const element = createElement('c-customer-order', { is: CustomerOrder });
        document.body.appendChild(element);
        getProducts.emit(products);
        await flush();
        selectCustomer(element, 'c1');
        addProduct(element);
        selectCustomer(element, 'c2');
        resolvePrice(10);
        await flush();
        expect(element.shadowRoot.querySelector('section[aria-label="Cart"]')).toBeNull();
    });

    it('retains the cart and reports an order failure', async () => {
        createOrder.mockRejectedValue({ body: { message: 'Save failed' } });
        const element = createElement('c-customer-order', { is: CustomerOrder });
        const toast = jest.fn();
        element.addEventListener('lightning__showtoast', toast);
        document.body.appendChild(element);
        getProducts.emit(products);
        await flush();
        selectCustomer(element, 'c1');
        addProduct(element);
        await flush();
        [...element.shadowRoot.querySelectorAll('lightning-button')]
            .find(button => button.label === 'Create Order').click();
        await flush();
        expect(element.shadowRoot.querySelector('section[aria-label="Cart"]')).not.toBeNull();
        expect(toast.mock.calls[0][0].detail.message).toBe('Save failed');
        expect(refreshApex).not.toHaveBeenCalled();
    });

    it('reports a refresh failure without treating a successful order as failed', async () => {
        refreshApex.mockRejectedValue({ body: { message: 'Refresh failed' } });
        const element = createElement('c-customer-order', { is: CustomerOrder });
        const toast = jest.fn();
        element.addEventListener('lightning__showtoast', toast);
        document.body.appendChild(element);
        getProducts.emit(products);
        await flush();
        selectCustomer(element, 'c1');
        addProduct(element);
        await flush();
        [...element.shadowRoot.querySelectorAll('lightning-button')]
            .find(button => button.label === 'Create Order').click();
        await flush();
        await flush();
        expect(element.shadowRoot.querySelector('section[aria-label="Cart"]')).toBeNull();
        expect(toast.mock.calls.map(call => call[0].detail.title))
            .toEqual(['Customer order created', 'Unable to refresh products']);
    });

    it('shows product loading errors', async () => {
        const element = createElement('c-customer-order', { is: CustomerOrder });
        document.body.appendChild(element);
        getProducts.error({ message: 'Access denied' });
        await flush();
        expect(element.shadowRoot.textContent).toContain('Access denied');
        expect(element.shadowRoot.textContent).not.toContain('No products found.');
    });

    it('requires a customer and reports missing prices', async () => {
        const element = createElement('c-customer-order', { is: CustomerOrder });
        const toast = jest.fn();
        element.addEventListener('lightning__showtoast', toast);
        document.body.appendChild(element);
        getProducts.emit(products);
        await flush();
        addProduct(element);
        expect(getPrice).not.toHaveBeenCalled();
        expect(toast.mock.calls[0][0].detail.message).toBe('Select a customer first.');
        selectCustomer(element, 'c1');
        getPrice.mockRejectedValue({ body: { message: 'No price' } });
        addProduct(element);
        await flush();
        expect(toast.mock.calls[1][0].detail.message).toBe('No price');
        expect(element.shadowRoot.querySelector('section[aria-label="Cart"]')).toBeNull();
    });
});
