import { LightningElement, wire } from 'lwc';
import getProducts from '@salesforce/apex/ProductController.getProducts';
import getPrice from '@salesforce/apex/ProductController.getPrice';
import createOrder from '@salesforce/apex/OrderController.createOrder';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getAccounts from '@salesforce/apex/ProductController.getAccounts';

export default class ProductLWC extends LightningElement {
    accountId;
    isCreatingOrder = false;
    pendingPrices = 0;
    accountOptions = [];

    @wire(getAccounts)
    wiredAccounts({ error, data }) {
        if (data) {
            this.accountOptions = data.map(account => ({ label: account.Name, value: account.Id }));
        } else if (error) {
            this.accountOptions = [];
            this.accountId = undefined;
            this.showError('Unable to load accounts', error);
        }
    }

    @wire(getProducts) products;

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
        this.accountId = event.detail.value;
    }

    async handleAddToCart(event) {
        const { productId, name, quantity } = event.detail;
        this.pendingPrices += 1;
        try {
            const price = await getPrice({ productId });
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
            this.showError('Unable to add product to cart', error);
        } finally {
            this.pendingPrices -= 1;
        }
    }

    get isOrderDisabled() {
        const isDisabled = !this.accountId || this.pendingPrices > 0 || this.isCreatingOrder;
        console.log('isOrderDisabled:', isDisabled);
        return isDisabled;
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
        return (this.products.data || []).filter(product => 
            product.Name.toLowerCase().includes(search) &&
            (this.stockFilter === 'all' || (this.stockFilter === 'inStock' && product.Stock_Quantity__c > 0) || (this.stockFilter === 'outOfStock' && product.Stock_Quantity__c === 0)) &&
            (this.categoryFilter === 'all' || product.Family?.toLowerCase() === this.categoryFilter)
        );
    }

}   