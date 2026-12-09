# Product and Price History Screen Wireframes

**Related Issue:** [#102 – Wireframes: Product and Price History Screens](https://github.com/Jhnngl01/BYTESQUAD/issues/102)  
**Repository:** BYTESQUAD  
**Document Type:** UI/UX Design Documentation

## 1. Overview

This document describes the proposed screen layouts for Product Management and Price History. The goal is to provide a clear interface for viewing products, managing product information, updating prices, and reviewing previous price changes.

These wireframes describe the expected interface and behavior. They do not confirm that the screens or backend functions have already been implemented.

## 2. Product Management Screen

### 2.1 Purpose

The Product Management screen allows authorized users to view, search, add, edit, and manage product records.

### 2.2 Proposed Layout

```text
---------------------------------------------------------
                    PRODUCT MANAGEMENT
---------------------------------------------------------
 Search products...                 [ + Add Product ]

 [Category ▼] [Status ▼] [Sort By ▼]

---------------------------------------------------------
| Product Name | Category | Price | Status | Actions     |
---------------------------------------------------------
| Product A    | Category | 100.00| Active | View Edit   |
| Product B    | Category | 150.00| Active | View Edit   |
| Product C    | Category | 200.00| Hidden | View Edit   |
---------------------------------------------------------

                    [Previous] [Next]
---------------------------------------------------------
```

### 2.3 Main Components

- **Page Title:** Identifies the Product Management section.
- **Search Field:** Searches products by name or other supported product identifiers.
- **Add Product Button:** Opens a form for creating a new product.
- **Category Filter:** Filters products by category.
- **Status Filter:** Filters products according to their availability or visibility status.
- **Sort Control:** Allows users to organize the product list.
- **Product Table:** Displays available product information.
- **Action Controls:** Provide access to viewing, editing, and other permitted product actions.
- **Pagination:** Allows users to navigate through larger product lists.

### 2.4 Add and Edit Product Form

The form should provide fields for the product information supported by the system.

Suggested fields:

- Product name
- Product description
- Product category
- Current price
- Product status or visibility, when supported
- Product image, if supported

Suggested actions:

- Save
- Cancel

The form should validate required fields and display clear messages when information is missing or invalid.

### 2.5 Product Status and Visibility

If the system supports product visibility, the interface should make the current state clear.

Suggested states:

- Published
- Unpublished

Users should only be able to change visibility when they have the required permission. The interface should show a confirmation or success message after a successful update.

## 3. Price History Screen

### 3.1 Purpose

The Price History screen allows authorized users to review previous price changes for a selected product. It helps users understand when prices changed and compare previous and current values.

### 3.2 Proposed Layout

```text
---------------------------------------------------------
                     PRICE HISTORY
---------------------------------------------------------

 Product: [ Select Product ▼ ]

 Current Price:  ₱100.00

 [Start Date] [End Date] [Apply Filter] [Reset]

---------------------------------------------------------
| Date       | Previous Price | New Price | Changed By  |
---------------------------------------------------------
| 2026-12-01 | ₱120.00        | ₱110.00   | User A      |
| 2026-12-05 | ₱110.00        | ₱100.00   | User B      |
---------------------------------------------------------

                    [Previous] [Next]
---------------------------------------------------------
```

### 3.3 Main Components

- **Product Selector:** Selects the product whose price history will be displayed.
- **Current Price:** Shows the current recorded price.
- **Date Filters:** Limits the displayed history to a selected date range.
- **Apply Filter Button:** Applies the selected date range.
- **Reset Button:** Clears the selected filters.
- **Price History Table:** Displays recorded price changes.
- **Pagination:** Supports navigation through historical records.

### 3.4 Price History Table Fields

Suggested columns:

| Field | Description |
|---|---|
| Date and Time | When the price change was recorded |
| Previous Price | Price before the change |
| New Price | Updated price |
| Changed By | User responsible for the change |
| Remarks | Optional explanation for the update |

The actual columns should match the information stored by the system.

## 4. Suggested User Interactions

### Product Management

1. User opens Product Management.
2. System displays the available product records.
3. User searches or filters the product list.
4. User selects a product to view or edit.
5. User updates the permitted product information.
6. System validates and saves the changes.
7. System displays a success or error message.

### Price History

1. User opens Price History.
2. User selects a product.
3. System displays its current price and available historical records.
4. User applies date filters if needed.
5. System displays matching price changes.
6. User reviews the previous and updated prices.

## 5. Validation and Error Handling

The interface should account for the following situations:

- Required product information is missing.
- A price contains an invalid or negative value.
- A selected product does not exist.
- No price history is available.
- No records match the selected filters.
- The user does not have permission to update product information.
- Saving or loading data fails.

Messages should explain the problem and provide a clear next step whenever possible.

## 6. Access and Permissions

Product and price management actions should follow the application's existing permission system.

Suggested permission considerations:

- Viewing products should require the appropriate viewing permission.
- Adding products should require the appropriate creation permission.
- Editing product information should require the appropriate update permission.
- Changing product visibility should require the appropriate publishing permission, if supported.
- Viewing price history should follow the application's reporting or product-view permissions.

The interface should hide or disable actions that the current user is not authorized to perform.

## 7. UI/UX Guidelines

- Keep the layout consistent with the existing BYTESQUAD interface.
- Use clear labels for all buttons and input fields.
- Make current product prices easy to identify.
- Use readable tables with consistent spacing.
- Provide visible loading, empty, success, and error states.
- Make forms responsive on smaller screens.
- Use confirmation dialogs for actions that could significantly affect product records.
- Keep navigation between Product Management and Price History straightforward.

## 8. Testing Checklist

### Product Management

- [ ] Product list displays correctly.
- [ ] Search returns matching products.
- [ ] Category and status filters work as expected.
- [ ] Add Product opens the correct form.
- [ ] Required fields are validated.
- [ ] Editing a product updates the displayed information.
- [ ] Unauthorized users cannot perform restricted actions.

### Price History

- [ ] Product selection works correctly.
- [ ] Current price is displayed correctly.
- [ ] Previous and new prices are displayed accurately.
- [ ] Date filters return the expected records.
- [ ] Empty history displays an appropriate message.
- [ ] Invalid date ranges are handled.
- [ ] Unauthorized access is restricted.

### General Interface

- [ ] Loading and error messages are visible.
- [ ] Tables remain readable on smaller screens.
- [ ] Buttons and navigation work correctly.
- [ ] Layout is consistent with the rest of the application.

## 9. Conclusion

The proposed Product Management and Price History screens provide a structured interface for managing product records and reviewing price changes. These layouts serve as a reference for UI development, implementation, and testing for Issue #102.