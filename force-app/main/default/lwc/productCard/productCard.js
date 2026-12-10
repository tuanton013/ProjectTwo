import { LightningElement, api } from 'lwc';

export default class ProductCard extends LightningElement {
    @api product;
    quantity = 1;

    get productName() {
        return this.product?.Name || 'Unnamed product';
    }

    get productCode() {
        return this.product?.ProductCode;
    }

    get family() {
        return this.product?.Family;
    }

    get description() {
        return this.product?.Description;
    }

    get stock() {
        return this.product?.Stock_Quantity__c ?? 'Not available';
    }

    get isMinimumQuantity() {
        return this.quantity === 1;
    }

    get isAddDisabled() {
        return !this.product?.Id;
    }

    handleDecrease() {
        if (this.quantity > 1) {
            this.quantity -= 1;
        }
    }

    handleIncrease() {
        this.quantity += 1;
    }

    handleAddToCart() {
        this.dispatchEvent(new CustomEvent('addtocart', {
            detail: {
                productId: this.product.Id,
                name: this.product.Name,
                quantity: this.quantity
            }
        }));
        this.quantity = 1;
    }
}