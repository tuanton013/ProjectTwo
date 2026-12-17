import { LightningElement, api } from 'lwc';
import getOrderForEdit from '@salesforce/apex/OrderEditingController.getOrderForEdit';
import saveOrder from '@salesforce/apex/OrderEditingController.saveOrder';

export default class OrderEditor extends LightningElement {
    @api orderId;
    @api orderType;

    lines = [];
    originalItems = [];
    products = [];
    selectedProduct;
    errorMessage;
    isLoading = true;
    isSaving = false;
    loadFailed = false;

    connectedCallback() {
        this.loadOrder();
    }

    async loadOrder() {
        try {
            // The server checks creator, order state, and item access before returning data.
            const data = await getOrderForEdit({ orderId: this.orderId, orderType: this.orderType });
            this.originalItems = data.lines.map(line => ({ ...line }));
            this.lines = data.lines.map(line => ({ ...line, hasPrice: true }));
            this.products = data.products;
        } catch (error) {
            this.loadFailed = true;
            this.errorMessage = error.body?.message || error.message || 'Unable to load the order.';
        } finally {
            this.isLoading = false;
        }
    }

    get isBusy() {
        return this.isLoading || this.isSaving || this.loadFailed;
    }

    get productOptions() {
        // Existing items are excluded to keep each product on only one line.
        const selected = new Set(this.lines.map(line => line.productId));
        return this.products.filter(product => !selected.has(product.Id))
            .map(product => ({ label: product.Name, value: product.Id }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    get addDisabled() {
        return this.isBusy || !this.selectedProduct;
    }

    get hasNoLines() {
        return !this.isLoading && !this.loadFailed && this.lines.length === 0;
    }

    handleProductChange(event) {
        this.selectedProduct = event.detail.value;
    }

    handleAdd() {
        const product = this.products.find(item => item.Id === this.selectedProduct);
        if (!product || this.addDisabled) {
            return;
        }
        // Re-adding an original product retains its saved price, not a price typed by the user.
        const original = this.originalItems.find(item => item.productId === product.Id);
        this.lines = [...this.lines, {
            productId: product.Id, name: product.Name, quantity: 1,
            price: original?.price, hasPrice: Boolean(original)
        }];
        this.selectedProduct = undefined;
    }

    handleQuantityChange(event) {
        const productId = event.target.dataset.productId;
        const quantity = event.target.value;
        this.lines = this.lines.map(line => (
            line.productId === productId ? { ...line, quantity } : line
        ));
    }

    handleRemove(event) {
        const productId = event.currentTarget.dataset.productId;
        this.lines = this.lines.filter(line => line.productId !== productId);
    }

    handleClose() {
        if (!this.isSaving) {
            this.dispatchEvent(new CustomEvent('close'));
        }
    }

    async handleSave() {
        if (this.isBusy) {
            return;
        }
        let valid = true;
        this.template.querySelectorAll('[data-quantity]').forEach(input => {
            if (!input.reportValidity()) {
                valid = false;
            }
        });
        if (!valid) {
            return;
        }
        this.isSaving = true;
        this.errorMessage = undefined;
        try {
            // Send the original snapshot to detect changes made by another editor.
            await saveOrder({
                orderId: this.orderId,
                orderType: this.orderType,
                originalItems: this.originalItems,
                cartItems: this.lines.map(line => ({ productId: line.productId, quantity: Number(line.quantity) }))
            });
            this.dispatchEvent(new CustomEvent('saved'));
        } catch (error) {
            this.errorMessage = error.body?.message || error.message || 'Unable to save the order.';
        } finally {
            this.isSaving = false;
        }
    }
}
