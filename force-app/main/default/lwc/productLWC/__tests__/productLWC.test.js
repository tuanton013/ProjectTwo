import { createElement } from '@lwc/engine-dom';
import ProductLWC from 'c/productLWC';
import getProducts from '@salesforce/apex/ProductController.getProducts';

jest.mock(
    '@salesforce/apex/ProductController.getProducts',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

const products = [
    { Id: '1', Name: 'Keyboard', Family: 'Electronics', Stock_Quantity__c: 2 },
    { Id: '2', Name: 'Monitor', Family: 'Electronics', Stock_Quantity__c: 0 },
    { Id: '3', Name: 'Mouse', Family: 'Accessories', Stock_Quantity__c: 3 },
    { Id: '4', Name: 'Other', Family: null, Stock_Quantity__c: 1 }
];

describe('c-product-lwc', () => {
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

        const items = element.shadowRoot.querySelectorAll('section li');
        expect(items).toHaveLength(2);
        expect(items[0].textContent).toContain('Keyboard: 5');
        expect(items[1].textContent).toContain('Monitor: 1');
    });
});
