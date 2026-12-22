import { createElement } from '@lwc/engine-dom';
import { refreshApex } from '@salesforce/apex';
import AccountList from 'c/accountList';
import getAccounts from '@salesforce/apex/AccountDirectoryController.getAccounts';

jest.mock(
    '@salesforce/apex/AccountDirectoryController.getAccounts',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn() }), { virtual: true });

const flushPromises = () => Promise.resolve();

describe('c-account-list', () => {
    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.clearAllMocks();
    });

    it('displays accessible accounts and reports loading errors', async () => {
        const element = createElement('c-account-list', { is: AccountList });
        document.body.appendChild(element);
        const accounts = [{ Id: '1', Name: 'Example', Phone: '555-0101' }];
        getAccounts.emit(accounts);
        await flushPromises();
        expect(element.shadowRoot.querySelector('lightning-datatable').data).toEqual(accounts);

        getAccounts.error({ message: 'Access denied' });
        await flushPromises();
        expect(element.shadowRoot.textContent).toContain('Access denied');
        expect(element.shadowRoot.textContent).not.toContain('No accounts found.');
    });

    it('opens the account form and refreshes the list on success', async () => {
        const element = createElement('c-account-list', { is: AccountList });
        document.body.appendChild(element);
        getAccounts.emit([]);
        refreshApex.mockResolvedValue();
        await flushPromises();
        expect(element.shadowRoot.textContent).toContain('No accounts found.');
        element.shadowRoot.querySelector('lightning-button').click();
        await flushPromises();
        const form = element.shadowRoot.querySelector('lightning-record-edit-form');
        expect(form.objectApiName).toBe('Account');
        expect([...element.shadowRoot.querySelectorAll('lightning-input-field')].map(field => field.fieldName))
            .toEqual(['Name', 'Phone', 'Website', 'Type', 'Industry']);
        form.dispatchEvent(new CustomEvent('success'));
        await flushPromises();
        expect(refreshApex).toHaveBeenCalledTimes(1);
        expect(element.shadowRoot.querySelector('lightning-record-edit-form')).toBeNull();
    });

    it('keeps the form open after a save error and permits cancellation', async () => {
        const element = createElement('c-account-list', { is: AccountList });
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
