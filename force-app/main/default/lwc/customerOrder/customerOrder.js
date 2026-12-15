import { LightningElement, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getCustomers from '@salesforce/apex/CustomerController.getCustomers';
import getProducts from '@salesforce/apex/CustomerOrderController.getProducts';
import getPrice from '@salesforce/apex/CustomerOrderController.getPrice';
import createOrder from '@salesforce/apex/CustomerOrderController.createOrder';
import { refreshApex } from '@salesforce/apex';

export default class CustomerOrder extends LightningElement {
    customerId;
    customerOptions = [];
    products = [];
    cartItems = [];
    searchTerm = '';
    customerError;
    productError;
    isLoadingProducts = true;
    isCreatingOrder = false;
    pendingPrices = 0;
    cartRevision = 0;

    @wire(getCustomers)
    wiredCustomers({ data, error }) {
        if (data) {
            this.customerOptions = data.map(customer => ({
                label: customer.Email__c ? `${customer.Name} (${customer.Email__c})` : customer.Name,
                value: customer.Id
            }));
            this.customerError = undefined;
        } else if (error) {
            this.customerOptions = [];
            this.clearCustomer();
            this.customerError = this.errorMessage(error);
        }
    }

    @wire(getProducts)
    wiredProducts(result) {
        this.productsResult = result;
        const { data, error } = result;
        if (data) {
            this.products = data;
            this.productError = undefined;
            this.isLoadingProducts = false;
        } else if (error) {
            this.products = [];
            this.productError = this.errorMessage(error);
            this.isLoadingProducts = false;
        }
    }

    get filteredProducts() {
        const search = this.searchTerm.trim().toLowerCase();
        return this.products.filter(product => product.Name.toLowerCase().includes(search));
    }

    get hasNoProducts() {
        return !this.isLoadingProducts && !this.productError && this.filteredProducts.length === 0;
    }

    get isOrderDisabled() {
        return !this.customerId || this.pendingPrices > 0 || this.isCreatingOrder || this.isLoadingProducts;
    }

    handleSearch(event) {
        this.searchTerm = event.target.value;
    }

    handleCustomerChange(event) {
        if (this.isCreatingOrder || event.detail.value === this.customerId) {
            return;
        }
        this.clearCustomer();
        this.customerId = event.detail.value;
    }

    clearCustomer() {
        this.clearCart();
        this.customerId = undefined;
    }

    clearCart() {
        this.cartRevision += 1;
        this.pendingPrices = 0;
        this.cartItems = [];
    }

    async handleAddToCart(event) {
        if (!this.customerId) {
            this.showError('Unable to add product', { message: 'Select a customer first.' });
            return;
        }
        if (this.isCreatingOrder) {
            return;
        }
        const { productId, name, quantity } = event.detail;
        const revision = this.cartRevision;
        this.pendingPrices += 1;
        try {
            const price = await getPrice({ customerId: this.customerId, productId });
            if (revision !== this.cartRevision) {
                return;
            }
            if (price == null || !Number.isFinite(Number(price))) {
                throw new Error('The product price is invalid.');
            }
            const existing = this.cartItems.find(item => item.productId === productId);
            if (existing && existing.quantity + quantity > 999999999) {
                throw new Error('The quantity is too large.');
            }
            this.cartItems = existing
                ? this.cartItems.map(item => (item.productId === productId
                    ? { ...item, quantity: item.quantity + quantity, price: item.price + Number(price) * quantity }
                    : item))
                : [...this.cartItems, { productId, name, quantity, price: Number(price) * quantity }];
        } catch (error) {
            if (revision === this.cartRevision) {
                this.showError('Unable to add product', error);
            }
        } finally {
            if (revision === this.cartRevision) {
                this.pendingPrices -= 1;
            }
        }
    }

    async handleCreateOrder() {
        if (this.isOrderDisabled || this.cartItems.length === 0) {
            return;
        }
        this.isCreatingOrder = true;
        try {
            const orderId = await createOrder({ customerId: this.customerId, cartItems: this.cartItems });
            this.clearCart();
            this.dispatchEvent(new ShowToastEvent({
                title: 'Customer order created',
                message: `Order ${orderId} was created.`,
                variant: 'success'
            }));
            try {
                await refreshApex(this.productsResult);
            } catch (error) {
                this.showError('Unable to refresh products', error);
            }
        } catch (error) {
            this.showError('Unable to create customer order', error);
        } finally {
            this.isCreatingOrder = false;
        }
    }

    errorMessage(error) {
        return error.body?.message || error.message || 'An unexpected error occurred.';
    }

    showError(title, error) {
        this.dispatchEvent(new ShowToastEvent({
            title,
            message: this.errorMessage(error),
            variant: 'error'
        }));
    }
}
