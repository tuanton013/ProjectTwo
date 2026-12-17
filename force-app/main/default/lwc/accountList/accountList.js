import { LightningElement, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getAccounts from '@salesforce/apex/AccountDirectoryController.getAccounts';

const COLUMNS = [
    { label: 'Account Name', fieldName: 'Name' },
    { label: 'Phone', fieldName: 'Phone', type: 'phone' },
    { label: 'Website', fieldName: 'Website' },
    { label: 'Type', fieldName: 'Type' },
    { label: 'Industry', fieldName: 'Industry' }
];

export default class AccountList extends LightningElement {
    columns = COLUMNS;
    accounts = [];
    errorMessage;
    isLoading = true;
    isCreateFormOpen = false;
    isSaving = false;
    accountsResult;

    @wire(getAccounts)
    wiredAccounts(result) {
        this.accountsResult = result;
        if (result.data) {
            this.accounts = result.data;
            this.errorMessage = undefined;
            this.isLoading = false;
        } else if (result.error) {
            this.accounts = [];
            this.errorMessage = result.error.body?.message || result.error.message || 'Unable to load accounts.';
            this.isLoading = false;
        }
    }

    get hasNoAccounts() {
        return !this.isLoading && !this.errorMessage && this.accounts.length === 0;
    }

    handleNew() {
        this.isCreateFormOpen = true;
    }

    handleClose() {
        if (!this.isSaving) {
            this.isCreateFormOpen = false;
        }
    }

    handleSubmit() {
        this.isSaving = true;
    }

    handleError() {
        this.isSaving = false;
    }

    async handleSuccess() {
        this.isSaving = false;
        this.isCreateFormOpen = false;
        this.dispatchEvent(new ShowToastEvent({
            title: 'Account created',
            message: 'The account was created successfully.',
            variant: 'success'
        }));
        try {
            await refreshApex(this.accountsResult);
        } catch (error) {
            this.dispatchEvent(new ShowToastEvent({
                title: 'Unable to refresh accounts',
                message: error.body?.message || error.message || 'Refresh the page to see the new account.',
                variant: 'error'
            }));
        }
    }
}
