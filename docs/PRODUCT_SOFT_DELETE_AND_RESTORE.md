# [S2-DEV-XX] Implement Product Soft Delete and Restore Functionality

## Overview
This pull request implements Product Soft Delete and Restore functionality, allowing products to be temporarily removed from the active product list without permanently deleting their database records.

## Changes Implemented
- Implemented soft delete functionality for products.
- Added the ability to restore previously deleted products.
- Ensured soft-deleted products no longer appear in the active product listing.
- Preserved deleted product records in the database.
- Added appropriate validation and error handling.
- Ensured product data remains consistent after deletion and restoration.
- Followed the existing project structure and coding conventions.

## Expected Behavior
1. Users with appropriate permissions can soft-delete products.
2. Deleted products are excluded from the active product list.
3. Soft-deleted products remain stored in the database.
4. Authorized users can restore previously deleted products.
5. Restored products become visible again in the active product list.
6. Existing product functionality remains unaffected.

## Testing
- [ ] Verify that products can be soft-deleted.
- [ ] Verify that deleted products no longer appear in the active list.
- [ ] Verify that deleted product records remain in the database.
- [ ] Verify that soft-deleted products can be restored.
- [ ] Verify that restored products appear in the active list.
- [ ] Verify that existing product functionality still works.
- [ ] Run relevant project tests.

## Related Issue
Closes #81