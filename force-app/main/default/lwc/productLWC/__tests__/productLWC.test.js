import { createElement } from '@lwc/engine-dom';
import ProductLWC from 'c/productLWC';
import getProducts from '@salesforce/apex/ProductController.getProducts';
import getPrice from '@salesforce/apex/ProductController.getPrice';
import createOrder from '@salesforce/apex/OrderController.createOrder';
import getAccounts from '@salesforce/apex/ProductController.getAccounts';

jest.mock(
    '@salesforce/apex/ProductController.getProducts',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

jest.mock(
    '@salesforce/apex/ProductController.getAccounts',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

jest.mock('@salesforce/apex/ProductController.getPrice', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/OrderController.createOrder', () => ({ default: jest.fn() }), { virtual: true });

const products = [
    { Id: '1', Name: 'Keyboard', Family: 'Electronics', Stock_Quantity__c: 2 },
    { Id: '2', Name: 'Monitor', Family: 'Electronics', Stock_Quantity__c: 0 },
    { Id: '3', Name: 'Mouse', Family: 'Accessories', Stock_Quantity__c: 3 },
    { Id: '4', Name: 'Other', Family: null, Stock_Quantity__c: 1 }
];

describe('c-product-lwc', () => {
    beforeEach(() => {
        getPrice.mockReset().mockResolvedValue(10);
        createOrder.mockReset();
    });

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it('shows all categories by default and allows returning to all', async () => {
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        getProducts.emit(products);
        await Promise.resolve();

        const category = element.shadowRoot.querySelectorAll('lightning-combobox')[1];
        expect(category.value).toBe('all');
        expect(element.shadowRoot.querySelectorAll('c-product-card')).toHaveLength(4);

        category.value = 'electronics';
        category.dispatchEvent(new CustomEvent('change'));
        await Promise.resolve();
        expect(element.shadowRoot.querySelectorAll('c-product-card')).toHaveLength(2);

        category.value = 'all';
        category.dispatchEvent(new CustomEvent('change'));
        await Promise.resolve();
        expect(element.shadowRoot.querySelectorAll('c-product-card')).toHaveLength(4);
    });

    it('loads accounts as dropdown options and reports loading errors', async () => {
        const element = createElement('c-product-lwc', { is: ProductLWC });
        const onToast = jest.fn();
        element.addEventListener('lightning__showtoast', onToast);
        document.body.appendChild(element);

        const accountDropdown = element.shadowRoot.querySelectorAll('lightning-combobox')[2];
        expect(accountDropdown.options).toEqual([]);
        getAccounts.emit([{ Id: 'account-1', Name: 'Customer' }]);
        await Promise.resolve();
        expect(accountDropdown.options).toEqual([{ label: 'Customer', value: 'account-1' }]);

        getAccounts.error();
        await Promise.resolve();
        expect(accountDropdown.options).toEqual([]);
        expect(onToast.mock.calls[0][0].detail.title).toBe('Unable to load accounts');
    });

    it('combines category and stock filters', async () => {
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        getProducts.emit(products);
        await Promise.resolve();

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

    it('collects products and combines quantities when the same product is added again', async () => {
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        getProducts.emit(products);
        await Promise.resolve();

        const cards = element.shadowRoot.querySelectorAll('c-product-card');
        cards[0].dispatchEvent(new CustomEvent('addtocart', {
            detail: { productId: '1', name: 'Keyboard', quantity: 2 }
        }));
        cards[1].dispatchEvent(new CustomEvent('addtocart', {
            detail: { productId: '2', name: 'Monitor', quantity: 1 }
        }));
        cards[0].dispatchEvent(new CustomEvent('addtocart', {
            detail: { productId: '1', name: 'Keyboard', quantity: 3 }
        }));
        await Promise.resolve();
        await Promise.resolve();

        const items = element.shadowRoot.querySelectorAll('section li');
        expect(items).toHaveLength(2);
        expect(items[0].textContent).toContain('Keyboard: 5');
        expect(items[1].textContent).toContain('Monitor: 1');
    });

    it('sends the whole cart and clears it after creating an order', async () => {
        createOrder.mockResolvedValue('order-1');
        const element = createElement('c-product-lwc', { is: ProductLWC });
        document.body.appendChild(element);
        getProducts.emit(products);
        await Promise.resolve();
        const cards = element.shadowRoot.querySelectorAll('c-product-card');
        cards[0].dispatchEvent(new CustomEvent('addtocart', {
            detail: { productId: '1', name: 'Keyboard', quantity: 2 }
        }));
        cards[1].dispatchEvent(new CustomEvent('addtocart', {
            detail: { productId: '2', name: 'Monitor', quantity: 1 }
        }));
        await Promise.resolve();
        await Promise.resolve();
        const button = element.shadowRoot.querySelector('lightning-button');
        expect(button.disabled).toBe(true);
        const accountPicker = element.shadowRoot.querySelectorAll('lightning-combobox')[2];
        accountPicker.dispatchEvent(new CustomEvent('change', { detail: { value: 'account-1' } }));
        await Promise.resolve();
        expect(button.disabled).toBe(false);
        accountPicker.dispatchEvent(new CustomEvent('change', { detail: { value: null } }));
        await Promise.resolve();
        expect(button.disabled).toBe(true);
        accountPicker.dispatchEvent(new CustomEvent('change', { detail: { value: 'account-1' } }));
        await Promise.resolve();
        element.shadowRoot.querySelector('lightning-button').click();
        await Promise.resolve();
        await Promise.resolve();

        expect(createOrder).toHaveBeenCalledWith({
            accountId: 'account-1',
            cartItems: [
                { productId: '1', name: 'Keyboard', quantity: 2, price: 20 },
                { productId: '2', name: 'Monitor', quantity: 1, price: 10 }
            ]
        });
        expect(element.shadowRoot.querySelector('lightning-button')).toBeNull();
    });

    it('keeps the cart and reports an error if creating an order fails', async () => {
        createOrder.mockRejectedValue({ body: { message: 'Order failed' } });
        const element = createElement('c-product-lwc', { is: ProductLWC });
        const onToast = jest.fn();
        element.addEventListener('lightning__showtoast', onToast);
        document.body.appendChild(element);
        getProducts.emit(products);
        await Promise.resolve();
        element.shadowRoot.querySelector('c-product-card').dispatchEvent(new CustomEvent('addtocart', {
            detail: { productId: '1', name: 'Keyboard', quantity: 1 }
        }));
        await Promise.resolve();
        await Promise.resolve();
        element.shadowRoot.querySelectorAll('lightning-combobox')[2].dispatchEvent(
            new CustomEvent('change', { detail: { value: 'account-1' } })
        );
        await Promise.resolve();
        element.shadowRoot.querySelector('lightning-button').click();
        await Promise.resolve();
        await Promise.resolve();

        expect(element.shadowRoot.querySelector('section li').textContent).toContain('Keyboard: 1');
        expect(onToast.mock.calls[0][0].detail.message).toBe('Order failed');
    });
});
