# Salesforce DX Project

Salesforce DX is a development approach that brings source-driven development, team collaboration, and continuous integration to the Salesforce Platform. Instead of working directly in an org through a web browser, you work with metadata as source files in a local DX project, track changes in version control, and deploy through automated processes.

This project template gets you started with the tools and structure you need to build Salesforce applications using source control, scratch orgs, and the Salesforce CLI.

## Prerequisites

Before you start, make sure you have:

- **Salesforce CLI** - Download from [developer.salesforce.com/tools/salesforcecli](https://developer.salesforce.com/tools/salesforcecli). See [Install Salesforce CLI](https://developer.salesforce.com/docs/atlas.en-us.sfdx_setup.meta/sfdx_setup/sfdx_setup_install_cli.htm) for details.
- **VS Code with Salesforce Extension Pack** - See [Installation Instructions](https://developer.salesforce.com/docs/platform/sfvscode-extensions/guide/install.html) for details. Includes the Agentforce Vibes extension.
- **A development org** - Sign up for a free Developer Edition org [here](https://developer.salesforce.com/signup).
- **Dev Hub enabled** (optional, required to create scratch orgs) - You can enable Dev Hub in your development org under Setup > Dev Hub.  See [Provide Developers Access to Salesforce DX Tools](https://developer.salesforce.com/docs/atlas.en-us.sfdx_dev.meta/sfdx_dev/sfdx_setup_dx_tools.htm).

## Project Structure

Your DX project follows this structure:

- **`force-app/main/default/`** - Your metadata source files live in this default package directory. You can configure additional package directories in the `sfdx-project.json` file.
- **`config/`** - Scratch org definitions and project settings
- **`scripts/`** - Automation scripts for common tasks
- **`sfdx-project.json`** - Project manifest that defines package directories, namespace, API version, and other project-level settings

See [Salesforce DX Project Configuration](https://developer.salesforce.com/docs/atlas.en-us.sfdx_dev.meta/sfdx_dev/sfdx_dev_ws_config.htm).

## Product card

Select an account to see its active products. Availability uses the existing
`Account_Product__c` object and its `Account__c` and `Product__c` lookups; those
fields must exist in the target org. Products without links are not shown or
orderable. A new product can be assigned to multiple accounts using the create
product form; it also receives an active standard price book entry.

The standard price book must be active. Users need Apex class access and
appropriate object, field, and record access to accounts, products, prices,
account-product links, orders, and order items. Availability is rechecked when
an order is created. Switching accounts clears the in-memory cart, which is
also cleared on refresh. Stock limits are not enforced.

Account orders created by the product component are stock orders. Their stock
is not changed at creation. Once products arrive, use **Receive stock** in
Account Stock Orders to add the ordered quantities to the existing shared
product stock. Add the Account Stock Order component to a Lightning app page,
home page, or component tab. An order can be received only once. The list shows the latest
200 stock orders; existing orders created before this feature are not marked
as stock orders and are not included. Other Salesforce orders are not eligible.
Stock is shared across accounts, not tracked separately per account. Refresh
other open inventory views to see changes. Received orders should not be edited
or deleted; later changes do not automatically adjust stock.

The order creator can edit a draft stock order's products and quantities before
receipt. The editor allows an empty order; an empty order cannot be received.
Existing item prices stay unchanged, while added products use active standard
prices and must be assigned to the account. Receipt and edits lock the order
to prevent the two actions from racing. The received-order restriction applies
to this application's editor, not Salesforce's standard pages or API.

Deploy the included Order fields `Stock_Order__c` and `Stock_Received__c` with
the updated controller, and assign the Stock Orders permission set. Users also
need the existing permissions and record access to create and read orders and
order items, and to access products and price books. Keep the receipt flags out
of editable page layouts so they are not manually reset.

## Customers

Add the Customer List component to a Lightning app or home page, or create a
Lightning component tab for it. It lists customers and provides a New Customer
form. The target org must have `Customer__c` with `Email__c`, `Gender__c`,
`Phone__c`, and `Status__c` fields. Users need access to the
`CustomerController` Apex class and appropriate customer object, field, and
record permissions. The form uses the object's configured picklist values and
validation rules.

## Accounts

The Account List component mirrors the customer directory and can be added to
a Lightning app or home page, component tab, or Experience Builder page. It
lists accessible accounts and provides a New Account form for name, phone,
website, type, and industry. Assign the Account Directory permission set and
provide access to the displayed fields and account records. The form uses the
org's configured picklist values and validation rules; additional required
fields or record-type requirements must also be satisfied by the org.

## Customer orders

Add the Customer Order component to a Lightning page or component tab. Sales
reps can select an existing customer and order any active product, including
products assigned to employee accounts. A product needs an active standard
price to be ordered. The server checks prices again when the order is placed;
the ordered quantity is subtracted from shared product stock. Orders are rejected
if stock is missing or insufficient. Changing customers or clearing the cart
discards its contents. Refresh other open inventory views to see stock changes.

Customer orders use the included `Customer_Order__c` and
`Customer_Order_Item__c` objects, independently of account-based Salesforce
Orders. The order tracking component shows only customer orders, newest first,
up to the 50 returned by its Apex query.
Customer order totals are calculated from each visible item's saved quantity
and unit price, rather than the order's `Total_Price__c` field. Users must have
access to all items on an order for its displayed total to be complete.
Assign the included Customer Orders permission set for Apex access and
permissions on the customer-order objects. Users also need appropriate object,
field, and record permissions for customers, products, and standard prices.
The permission set grants product stock edit access for checkout.
The order creator can edit products and quantities at any customer-order status.
Increasing quantities deducts additional stock, and reducing or removing items
returns the difference to shared stock. An order may be empty; prices for
existing items stay unchanged and added products use active standard prices.
The user must have access to every item, product, and stock record being edited.
The editor rejects stale snapshots, insufficient stock, and missing stock.
Changes made directly through Salesforce's standard pages or API do not use
this editor's stock-adjustment logic and can leave stock inconsistent.

The included `Stock_Deducted__c` marker is set only after checkout deducts
stock. Earlier orders default to false and cannot be edited because their stock
history is unknown; no existing records are automatically changed. The customer
permission set makes this marker read-only, and checkout sets it in system mode
after its user-mode stock update. Restrict other users' ability to edit the
marker. Deploy the new `OrderEditingController` and updated permission sets
alongside the new field and components.
The local metadata uses private sharing for both customer orders and items;
confirm your org's sharing settings before deploying it. Items use a lookup to
their order and don't automatically inherit its sharing. The local lookup clears
when its order is deleted; verify that deletion behavior before deployment.
This flow expects a single active standard price per product and does not
support currency selection.
Order items retain the product name and unit price captured at checkout; the
product link is cleared if the product is deleted.

The Customer Order Item fields `Product_Name__c` (Text 255), `Quantity__c`
(Number 9, 0), and `Unit_Price__c` (Currency 18, 2) must exist in the org.
The controller fills both order and item text names automatically.

## Get Started

Ready to start developing? The [Get Started with Salesforce DX](https://developer.salesforce.com/docs/atlas.en-us.sfdx_dev.meta/sfdx_dev/sfdx_dev_get_started_dx.htm) guide walks you through your first project, from creating a scratch org to creating a simple Apex class or LWC to deploying your code to a sandbox.

## Common Salesforce CLI Commands

Here are common CLI commands that you'll use the most:

- `sf org login web`: Authorize an org
- `sf org open`: Open your org in a browser
- `sf org create scratch`: Create a scratch org
- `sf project deploy start`: Deploy metadata to your org
- `sf project retrieve start`: Retrieve metadata from your org
- `sf template generate <artifact>`: Scaffold new components, such as Apex classes and triggers, LWC components, Lightning apps, and more
- `sf apex <command>`: Run Apex tests, run anonymous Apex blocks, and view logs
- `sf data <command>`: Work with test data
- `sf alias <command>`: Manage org aliases
- `sf config <command>`: Configure CLI settings

## Use Agentforce Vibes to Build Lightning Apps

Transform your ideas into custom Lightning apps that extend CRM workflows directly in Lightning Experience. Through natural conversations with Agentforce Vibes, implement custom objects and fields, complex business logic, and dynamic UI components. See [Build a Lightning App Using Agentforce Vibes](https://developer.salesforce.com/docs/platform/einstein-for-devs/guide/lexapp-overview.html).

## Additional Resources

- [Agentforce Vibes Developer Guide](https://developer.salesforce.com/docs/platform/einstein-for-devs/guide/einstein-overview.html)
- [Salesforce CLI Installation Guide](https://developer.salesforce.com/docs/atlas.en-us.sfdx_setup.meta/sfdx_setup/sfdx_setup_intro.htm)
- [Salesforce DX Developer Guide](https://developer.salesforce.com/docs/atlas.en-us.sfdx_dev.meta/sfdx_dev/)
- [Salesforce CLI Command Reference](https://developer.salesforce.com/docs/atlas.en-us.sfdx_cli_reference.meta/sfdx_cli_reference/)
- [Salesforce CLI Plugin Development Guide](https://developer.salesforce.com/docs/platform/salesforce-cli-plugin/guide/conceptual-overview.html)
- [Salesforce VS Code Extensions Documentation](https://developer.salesforce.com/tools/vscode/)

