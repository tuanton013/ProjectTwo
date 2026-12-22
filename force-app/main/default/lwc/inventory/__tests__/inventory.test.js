import { createElement } from '@lwc/engine-dom';
import Inventory from 'c/inventory';
import getInventory from '@salesforce/apex/ProductController.getInventory';

jest.mock('@salesforce/apex/ProductController.getInventory', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

describe('c-inventory', () => {
    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it('shows loading until inventory is available, then shows the empty state', async () => {
        const element = createElement('c-inventory', { is: Inventory });
        document.body.appendChild(element);
        expect(element.shadowRoot.querySelector('lightning-spinner')).not.toBeNull();
        expect(element.shadowRoot.textContent).not.toContain('No products found.');
        getInventory.emit([]);
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('lightning-spinner')).toBeNull();
        expect(element.shadowRoot.textContent).toContain('No products found.');
    });

    it('shows errors instead of the empty state', async () => {
        const element = createElement('c-inventory', { is: Inventory });
        document.body.appendChild(element);
        getInventory.error({ message: 'Access denied' });
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('lightning-spinner')).toBeNull();
        expect(element.shadowRoot.textContent).toContain('Access denied');
        expect(element.shadowRoot.textContent).not.toContain('No products found.');
    });
});
