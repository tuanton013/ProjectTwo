import { LightningElement, api } from 'lwc';

export default class ProductCard extends LightningElement {
    @api product;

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
        return this.productStock ?? this.product?.Stock_Quantity__c ?? 'Not available';
    }
}
