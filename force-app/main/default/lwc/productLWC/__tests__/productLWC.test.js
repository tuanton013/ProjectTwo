import { createElement } from '@lwc/engine-dom';
import ProductLWC from 'c/productLWC';
import getProducts from '@salesforce/apex/ProductController.getProducts';
import getAccounts from '@salesforce/apex/ProductController.getAccounts';
import getPrice from '@salesforce/apex/ProductController.getPrice';
import createProduct from '@salesforce/apex/ProductController.createProduct';
import createOrder from '@salesforce/apex/OrderController.createOrder';
import getStockOrders from '@salesforce/apex/OrderController.getStockOrders';
import receiveStockOrder from '@salesforce/apex/OrderController.receiveStockOrder';
import { refreshApex } from '@salesforce/apex';

jest.mock('@salesforce/apex/ProductController.getProducts', () => ({ default: jest.fn() }), { virtual: true });
jest.mock(
    '@salesforce/apex/ProductController.getAccounts',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock('@salesforce/apex/ProductController.getPrice', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/ProductController.createProduct', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/OrderController.createOrder', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/OrderController.getStockOrders', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/OrderController.receiveStockOrder', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn() }), { virtual: true });

const products = [
    { Id: '1', Name: 'Keyboard', Family: 'Electronics', Stock_Quantity__c: 2 },
    { Id: '2', Name: 'Monitor', Family: 'Electronics', Stock_Quantity__c: 0 },
    { Id: '3', Name: 'Mouse', Family: 'Accessories', Stock_Quantity__c: 3 }
];

async function selectAccount(element, accountId) {
    element.shadowRoot.querySelectorAll('lightning-combobox')[2].dispatchEvent(
        new CustomEvent('change', { detail: { value: accountId } })
    );
    await Promise.resolve();
    await Promise.resolve();
}

describe('c-product-lwc', () => {
    beforeEach(() => {
        getProducts.mockReset().mockResolvedValue(products);
        getPrice.mockReset().mockResolvedValue(10);
        createProduct.mockReset();
        createOrder.mockReset();
        receiveStockOrder.mockReset();
        refreshApex.mockReset().mockResolvedValue();
    });

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it('loads products only after selecting an account and retains the filters', async () => {
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        expect(getProducts).not.toHaveBeenCalled();
        expect(element.shadowRoot.querySelectorAll('c-product-card')).toHaveLength(0);

        await selectAccount(element, 'account-1');
        expect(getProducts).toHaveBeenCalledWith({ accountId: 'account-1' });
        expect(element.shadowRoot.querySelectorAll('c-product-card')).toHaveLength(3);

        const [stock, category] = element.shadowRoot.querySelectorAll('lightning-combobox');
        category.value = 'electronics';
        category.dispatchEvent(new CustomEvent('change'));
        stock.value = 'outOfStock';
        stock.dispatchEvent(new CustomEvent('change'));
        await Promise.resolve();
        const cards = element.shadowRoot.querySelectorAll('c-product-card');
        expect(cards).toHaveLength(1);
        expect(cards[0].product.Name).toBe('Monitor');
    });

    it('loads account options and surfaces errors', async () => {
        const element = createElement('c-product-lwc', { is: ProductLWC });
        const onToast = jest.fn();
        element.addEventListener('lightning__showtoast', onToast);
        document.body.appendChild(element);
        const accountDropdown = element.shadowRoot.querySelectorAll('lightning-combobox')[2];
        getAccounts.emit([{ Id: 'account-1', Name: 'Customer' }]);
        await Promise.resolve();
        expect(accountDropdown.options).toEqual([{ label: 'Customer', value: 'account-1' }]);
        getAccounts.error();
        await Promise.resolve();
        expect(accountDropdown.options).toEqual([]);
        expect(onToast.mock.calls[0][0].detail.title).toBe('Unable to load accounts');
    });

    it('clears the cart when accounts change and ignores an old price response', async () => {
        let resolvePrice;
        getPrice.mockReturnValue(new Promise(resolve => { resolvePrice = resolve; }));
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        await selectAccount(element, 'account-1');
        element.shadowRoot.querySelector('c-product-card').dispatchEvent(new CustomEvent('addtocart', {
            detail: { productId: '1', name: 'Keyboard', quantity: 1 }
        }));
        expect(getPrice).toHaveBeenCalledWith({ productId: '1', accountId: 'account-1' });
        await selectAccount(element, 'account-2');
        resolvePrice(10);
        await Promise.resolve();
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('section[aria-label="Cart"]')).toBeNull();
        expect(getProducts).toHaveBeenLastCalledWith({ accountId: 'account-2' });
    });

    it('does not show stale products when an earlier account request finishes late', async () => {
        let resolveFirst;
        getProducts.mockReset()
            .mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }))
            .mockResolvedValueOnce([products[1]]);
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        await selectAccount(element, 'account-1');
        await selectAccount(element, 'account-2');
        resolveFirst([products[0]]);
        await Promise.resolve();
        await Promise.resolve();

        const cards = element.shadowRoot.querySelectorAll('c-product-card');
        expect(cards).toHaveLength(1);
        expect(cards[0].product.Name).toBe('Monitor');
    });

    it('creates a product for multiple accounts and reloads the selected account', async () => {
        createProduct.mockResolvedValue('product-1');
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        getAccounts.emit([{ Id: 'account-1', Name: 'One' }, { Id: 'account-2', Name: 'Two' }]);
        await selectAccount(element, 'account-1');
        element.shadowRoot.querySelector('lightning-button').click();
        await Promise.resolve();

        const name = element.shadowRoot.querySelector('[data-field="name"]');
        name.value = 'New keyboard';
        name.dispatchEvent(new CustomEvent('change'));
        const price = element.shadowRoot.querySelector('[data-field="price"]');
        price.value = '10.25';
        price.dispatchEvent(new CustomEvent('change'));
        element.shadowRoot.querySelector('lightning-dual-listbox').dispatchEvent(
            new CustomEvent('change', { detail: { value: ['account-1', 'account-2'] } })
        );
        await Promise.resolve();
        element.shadowRoot.querySelectorAll('[data-create-field]').forEach(field => {
            field.reportValidity = jest.fn().mockReturnValue(true);
        });
        const save = Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(button => button.label === 'Save product');
        save.click();
        await Promise.resolve();
        await Promise.resolve();

        expect(createProduct).toHaveBeenCalledWith({
            name: 'New keyboard', description: '', productCode: '', family: '',
            stockQuantity: 0, price: 10.25, accountIds: ['account-1', 'account-2']
        });
        expect(getProducts).toHaveBeenCalledTimes(2);
        expect(getProducts).toHaveBeenLastCalledWith({ accountId: 'account-1' });
    });

    it('sends the selected account and cart when creating an order', async () => {
        createOrder.mockResolvedValue('order-1');
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        getStockOrders.emit([]);
        await selectAccount(element, 'account-1');
        element.shadowRoot.querySelector('c-product-card').dispatchEvent(new CustomEvent('addtocart', {
            detail: { productId: '1', name: 'Keyboard', quantity: 2 }
        }));
        await Promise.resolve();
        await Promise.resolve();
        const orderButton = Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(button => button.label === 'Create Order');
        orderButton.click();
        await Promise.resolve();
        await Promise.resolve();
        expect(createOrder).toHaveBeenCalledWith({
            accountId: 'account-1',
            cartItems: [{ productId: '1', name: 'Keyboard', quantity: 2, price: 20 }]
        });
        expect(refreshApex).toHaveBeenCalled();
        expect(element.shadowRoot.querySelector('section[aria-label="Cart"]')).toBeNull();
    });

    it('receives an unreceived stock order and refreshes the orders and products', async () => {
        receiveStockOrder.mockResolvedValue();
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        getStockOrders.emit([
            { id: 'order-1', received: false },
            { id: 'order-2', received: true }
        ]);
        await selectAccount(element, 'account-1');
        const table = element.shadowRoot.querySelector('c-account-stock-order')
            .shadowRoot.querySelector('lightning-datatable');
        expect(table.data.map(order => order.receiveDisabled)).toEqual([false, true]);
        table.dispatchEvent(new CustomEvent('rowaction', {
            detail: { action: { name: 'receive' }, row: table.data[0] }
        }));
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        expect(receiveStockOrder).toHaveBeenCalledWith({ orderId: 'order-1' });
        expect(refreshApex).toHaveBeenCalled();
        expect(getProducts).toHaveBeenCalledTimes(2);
    });
});
