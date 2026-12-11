import { createElement } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import CustomerList from 'c/customerList';
import getCustomers from '@salesforce/apex/CustomerController.getCustomers';

jest.mock(
    '@salesforce/apex/CustomerController.getCustomers',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn() }), { virtual: true });

const flushPromises = () => Promise.resolve();

describe('c-customer-list', () => {
    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.clearAllMocks();
    });

    it('displays customers and the empty state', async () => {
        const element = createElement('c-customer-list', { is: CustomerList });
        document.body.appendChild(element);
        const customers = [{ Id: '1', Name: 'Alex', Email__c: 'alex@example.com' }];
        getCustomers.emit(customers);
        await flushPromises();
        expect(element.shadowRoot.querySelector('lightning-datatable').data).toEqual(customers);
        expect(element.shadowRoot.textContent).not.toContain('No customers found.');

        getCustomers.emit([]);
        await flushPromises();
        expect(element.shadowRoot.textContent).toContain('No customers found.');
    });

    it('shows loading errors rather than an empty state', async () => {
        const element = createElement('c-customer-list', { is: CustomerList });
        document.body.appendChild(element);
        getCustomers.error({ message: 'Access denied' });
        await flushPromises();
        expect(element.shadowRoot.textContent).toContain('Access denied');
        expect(element.shadowRoot.textContent).not.toContain('No customers found.');
    });

    it('opens the form and refreshes the list after a successful save', async () => {
        const element = createElement('c-customer-list', { is: CustomerList });
        document.body.appendChild(element);
        getCustomers.emit([]);
        refreshApex.mockResolvedValue();
        await flushPromises();
        element.shadowRoot.querySelector('lightning-button').click();
        await flushPromises();
        const form = element.shadowRoot.querySelector('lightning-record-edit-form');
        expect(form.objectApiName).toBe('Customer__c');
        expect([...element.shadowRoot.querySelectorAll('lightning-input-field')].map(field => field.fieldName))
            .toEqual(['Name', 'Email__c', 'Gender__c', 'Phone__c', 'Status__c']);
        form.dispatchEvent(new CustomEvent('success'));
        await flushPromises();
        expect(refreshApex).toHaveBeenCalledTimes(1);
        expect(element.shadowRoot.querySelector('lightning-record-edit-form')).toBeNull();
    });

    it('keeps the form open after a save error and permits cancellation', async () => {
        const element = createElement('c-customer-list', { is: CustomerList });
        document.body.appendChild(element);
        element.shadowRoot.querySelector('lightning-button').click();
        await flushPromises();
        const form = element.shadowRoot.querySelector('lightning-record-edit-form');
        form.dispatchEvent(new CustomEvent('submit'));
        await flushPromises();
        const cancel = [...element.shadowRoot.querySelectorAll('lightning-button')].find(button => button.label === 'Cancel');
        expect(cancel.disabled).toBe(true);
        form.dispatchEvent(new CustomEvent('error'));
        await flushPromises();
        expect(cancel.disabled).toBe(false);
        cancel.click();
        await flushPromises();
        expect(element.shadowRoot.querySelector('lightning-record-edit-form')).toBeNull();
    });
});
