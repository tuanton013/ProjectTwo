import { LightningElement, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getCustomers from '@salesforce/apex/CustomerController.getCustomers';

const COLUMNS = [
    { label: 'Customer Name', fieldName: 'Name' },
    { label: 'Email', fieldName: 'Email__c', type: 'email' },
    { label: 'Gender', fieldName: 'Gender__c' },
    { label: 'Phone', fieldName: 'Phone__c', type: 'phone' },
    { label: 'Status', fieldName: 'Status__c' }
];

export default class CustomerList extends LightningElement {
    columns = COLUMNS;
    customers = [];
    errorMessage;
    isLoading = true;
    isCreateFormOpen = false;
    isSaving = false;
    customersResult;

    @wire(getCustomers)
    wiredCustomers(result) {
        this.customersResult = result;
        if (result.data) {
            this.customers = result.data;
            this.errorMessage = undefined;
            this.isLoading = false;
        } else if (result.error) {
            this.customers = [];
            this.errorMessage = result.error.body?.message || result.error.message || 'Unable to load customers.';
            this.isLoading = false;
        }
    }

    get hasNoCustomers() {
        return !this.isLoading && !this.errorMessage && this.customers.length === 0;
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
            title: 'Customer created',
            message: 'The customer was created successfully.',
            variant: 'success'
        }));
        try {
            await refreshApex(this.customersResult);
        } catch (error) {
            this.dispatchEvent(new ShowToastEvent({
                title: 'Unable to refresh customers',
                message: error.body?.message || error.message || 'Refresh the page to see the new customer.',
                variant: 'error'
            }));
        }
    }
}
