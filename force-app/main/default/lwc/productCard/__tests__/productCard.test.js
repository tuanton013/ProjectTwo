import { createElement } from '@lwc/engine-dom';
import ProductCard from 'c/productCard';

describe('c-product-card', () => {
    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it('displays the product information supplied by the parent', () => {
        const element = createElement('c-product-card', { is: ProductCard });
        element.product = {
            Name: 'Keyboard',
            ProductCode: 'KEY-1',
            Family: 'Accessories',
            Description: 'A compact keyboard',
            Stock_Quantity__c: 0
        };
        document.body.appendChild(element);

        const text = element.shadowRoot.textContent;
        expect(text).toContain('Keyboard');
        expect(text).toContain('KEY-1');
        expect(text).toContain('Accessories');
        expect(text).toContain('A compact keyboard');
        expect(text).toContain('Stock quantity');
        expect(text).toContain('0');
    });

    it('uses the product record when individual inputs are not supplied', () => {
        const element = createElement('c-product-card', { is: ProductCard });
        element.product = { Name: 'Mouse', Stock_Quantity__c: 12 };
        document.body.appendChild(element);

        expect(element.shadowRoot.textContent).toContain('Mouse');
        expect(element.shadowRoot.textContent).toContain('12');
        expect(element.shadowRoot.textContent).not.toContain('Product code');
        expect(element.shadowRoot.textContent).not.toContain('Description');
    });

    it('shows placeholders when product information is unavailable', () => {
        const element = createElement('c-product-card', { is: ProductCard });
        document.body.appendChild(element);

        expect(element.shadowRoot.textContent).toContain('Unnamed product');
        expect(element.shadowRoot.textContent).toContain('Not available');
    });

    it('selects a positive quantity and sends it with the product', async () => {
        const element = createElement('c-product-card', { is: ProductCard });
        element.product = { Id: '1', Name: 'Keyboard' };
        const onAddToCart = jest.fn();
        element.addEventListener('addtocart', onAddToCart);
        document.body.appendChild(element);

        const [decrease, increase] = element.shadowRoot.querySelectorAll('lightning-button-icon');
        expect(decrease.disabled).toBe(true);
        increase.click();
        increase.click();
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('.quantity').textContent).toBe('3');

        decrease.click();
        await Promise.resolve();
        element.shadowRoot.querySelector('lightning-button').click();
        await Promise.resolve();
        expect(onAddToCart.mock.calls[0][0].detail).toEqual({
            productId: '1',
            name: 'Keyboard',
            quantity: 2
        });
        expect(element.shadowRoot.querySelector('.quantity').textContent).toBe('1');
        expect(decrease.disabled).toBe(true);
    });
});
