import { LightningElement, wire } from 'lwc';
import getProducts from '@salesforce/apex/ProductController.getProducts';
import getPrice from '@salesforce/apex/ProductController.getPrice';
import createOrder from '@salesforce/apex/OrderController.createOrder';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getAccounts from '@salesforce/apex/ProductController.getAccounts';
import createProduct from '@salesforce/apex/ProductController.createProduct';

export default class ProductLWC extends LightningElement {
    accountId;
    isCreatingOrder = false;
    pendingPrices = 0;
    accountOptions = [];
    productRecords = [];
    accountRevision = 0;
    productRequestId = 0;
    isLoadingProducts = false;
    isCreateFormOpen = false;
    isCreatingProduct = false;
    selectedProductAccounts = [];
    newProduct = { name: '', description: '', productCode: '', family: '', stockQuantity: '0', price: '' };

    @wire(getAccounts)
    wiredAccounts({ error, data }) {
        if (data) {
            // A combobox option needs a visible label and an account ID as its value.
            this.accountOptions = data.map(account => ({ label: account.Name, value: account.Id }));
        } else if (error) {
            this.accountOptions = [];
            this.clearAccountContext();
            this.showError('Unable to load accounts', error);
        }
    }

    searchTerm = '';
    stockFilter = 'all';
    categoryFilter = 'all';
    cartItems = [];
    categoryOptions = [
        { label: 'All', value: 'all' },
        { label: 'Electronics', value: 'electronics' },
        { label: 'Accessories', value: 'accessories' },
        { label: 'Office', value: 'office' },
        { label: 'Audio', value: 'audio'},
        { label: 'Displays', value: 'displays' },
        { label: 'Storage', value: 'storage' }
    ];
    stockOptions = [
        { label: 'All', value: 'all' },
        { label: 'In Stock', value: 'inStock' },
        { label: 'Out of Stock', value: 'outOfStock' }
    ];

    get productFamilyOptions() {
        return [
            { label: 'None', value: '' },
            ...this.categoryOptions.slice(1).map(option => ({ label: option.label, value: option.label }))
        ];
    }

    get hasNoMatchingProducts() {
        return Boolean(this.accountId) && !this.isLoadingProducts && this.filteredProducts.length === 0;
    }

    handleSearchTermChange(event) {
        this.searchTerm = event.target.value;
    }
    
    handleStockFilterChange(event) {
        this.stockFilter = event.target.value;
    }
    handleCategoryFilterChange(event) {
        this.categoryFilter = event.target.value;
    }

    handleAccountChange(event) {
        if (this.isCreatingOrder || event.detail.value === this.accountId) {
            return;
        }
        // Products and cart items belong to the previous account, so discard that context.
        this.clearAccountContext();
        this.accountId = event.detail.value;
        if (this.accountId) {
            this.loadProducts(this.accountId);
        }
    }

    clearAccountContext() {
        this.accountId = undefined;
        // Incrementing the tokens makes outstanding requests for the old account stale.
        this.accountRevision += 1;
        this.productRequestId += 1;
        this.pendingPrices = 0;
        this.isLoadingProducts = false;
        this.productRecords = [];
        this.cartItems = [];
    }

    async loadProducts(accountId) {
        // Only the most recent request may update the list after an account switch.
        const requestId = ++this.productRequestId;
        this.isLoadingProducts = true;
        this.productRecords = [];
        try {
            const products = await getProducts({ accountId });
            if (requestId === this.productRequestId) {
                this.productRecords = products;
            }
        } catch (error) {
            if (requestId === this.productRequestId) {
                this.showError('Unable to load products', error);
            }
        } finally {
            if (requestId === this.productRequestId) {
                this.isLoadingProducts = false;
            }
        }
    }

    handleToggleCreateForm() {
        if (!this.isCreatingProduct) {
            this.isCreateFormOpen = !this.isCreateFormOpen;
        }
    }

    handleProductFieldChange(event) {
        // Each input's data-field names the property to update without changing the others.
        this.newProduct = { ...this.newProduct, [event.target.dataset.field]: event.target.value };
    }

    handleProductFamilyChange(event) {
        this.newProduct = { ...this.newProduct, family: event.detail.value };
    }

    handleProductAccountsChange(event) {
        this.selectedProductAccounts = event.detail.value;
    }

    handleClearCart() {
        this.cartItems = [];
    }

    async handleCreateProduct() {
        if (this.isCreatingProduct) {
            return;
        }
        // Ask each form control to display its validation message before calling Apex.
        let valid = true;
        this.template.querySelectorAll('[data-create-field]').forEach(field => {
            if (!field.reportValidity()) {
                valid = false;
            }
        });
        if (!valid) {
            return;
        }
        this.isCreatingProduct = true;
        try {
            // Spread the product fields and pass the selected account IDs to Apex.
            await createProduct({
                ...this.newProduct,
                stockQuantity: Number(this.newProduct.stockQuantity),
                price: Number(this.newProduct.price),
                accountIds: this.selectedProductAccounts
            });
            this.newProduct = { name: '', description: '', productCode: '', family: '', stockQuantity: '0', price: '' };
            this.selectedProductAccounts = [];
            this.isCreateFormOpen = false;
            this.dispatchEvent(new ShowToastEvent({
                title: 'Product created',
                message: 'The product and its account assignments were created.',
                variant: 'success'
            }));
            // Refresh the currently selected account after the product is saved.
            if (this.accountId) {
                await this.loadProducts(this.accountId);
            }
        } catch (error) {
            this.showError('Unable to create product', error);
        } finally {
            this.isCreatingProduct = false;
        }
    }

    async handleAddToCart(event) {
        const { productId, name, quantity } = event.detail;
        const accountId = this.accountId;
        // Remember the account version so a late price response cannot update another cart.
        const revision = this.accountRevision;
        if (!accountId) {
            this.showError('Unable to add product to cart', { message: 'Select an account first.' });
            return;
        }
        this.pendingPrices += 1;
        try {
            const price = await getPrice({ productId, accountId });
            if (revision !== this.accountRevision) {
                return;
            }
            if (price == null || !Number.isFinite(Number(price))) {
                throw new Error('The product price is invalid.');
            }
            const existingItem = this.cartItems.find(item => item.productId === productId);
            if (existingItem) {
                this.cartItems = this.cartItems.map(item =>
                    item.productId === productId
                        ? { ...item, quantity: item.quantity + quantity,
                            price: item.price + Number(price) * quantity }
                        : item
                );
            } else {
                this.cartItems = [...this.cartItems, { productId, name, quantity, price: Number(price) * quantity }];
            }
        } catch (error) {
            if (revision === this.accountRevision) {
                this.showError('Unable to add product to cart', error);
            }
        } finally {
            if (revision === this.accountRevision) {
                this.pendingPrices -= 1;
            }
        }
    }

    get isOrderDisabled() {
        return !this.accountId || this.pendingPrices > 0 || this.isCreatingOrder || this.isLoadingProducts;
    }

    async handleCreateOrder() {
        if (this.isOrderDisabled || this.cartItems.length === 0) {
            return;
        }
        const submittedItems = this.cartItems.map(item => ({ ...item }));
        this.isCreatingOrder = true;
        try {
            const orderId = await createOrder({ accountId: this.accountId, cartItems: submittedItems });
            this.cartItems = this.cartItems.flatMap(item => {
                const submitted = submittedItems.find(line => line.productId === item.productId);
                if (!submitted) {
                    return [item];
                }
                const quantity = item.quantity - submitted.quantity;
                return quantity > 0
                    ? [{ ...item, quantity, price: item.price - submitted.price }]
                    : [];
            });
            this.dispatchEvent(new ShowToastEvent({
                title: 'Order created',
                message: `Order ${orderId} was created.`,
                variant: 'success'
            }));
        } catch (error) {
            this.showError('Unable to create order', error);
        } finally {
            this.isCreatingOrder = false;
        }
    }

    showError(title, error) {
        this.dispatchEvent(new ShowToastEvent({
            title,
            message: error.body?.message || error.message || 'An unexpected error occurred.',
            variant: 'error'
        }));
    }

    get filteredProducts(){
        const search = this.searchTerm.toLowerCase();
        return this.productRecords.filter(product => 
            product.Name.toLowerCase().includes(search) &&
            (this.stockFilter === 'all' || (this.stockFilter === 'inStock' && product.Stock_Quantity__c > 0) || (this.stockFilter === 'outOfStock' && product.Stock_Quantity__c === 0)) &&
            (this.categoryFilter === 'all' || product.Family?.toLowerCase() === this.categoryFilter)
        );
    }

}