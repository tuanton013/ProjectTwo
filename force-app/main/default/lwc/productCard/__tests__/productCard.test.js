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
            Stock_Quantity__c: 7
        };
        element.name = 'Keyboard';
        element.productStock = 0;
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
});
