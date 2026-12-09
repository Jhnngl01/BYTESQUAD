

# Customer and Product Active Views and Indexes

**Related Issue:** #49 – Customer and Product Active Views and Indexes  
**Repository:** BYTESQUAD  
**Document Type:** Database Views and Performance Documentation

## 1. Overview

This document describes the purpose and recommended structure of database views for active customers and products, together with indexes that can improve data retrieval performance.

The goal is to provide a consistent way to retrieve active records while helping frequently used queries run efficiently.

The SQL examples are illustrative templates. Table names, column names, and active-status conditions must be checked against the actual BYTESQUAD database schema before use.

## 2. Active Customer View

The active customer view provides a reusable query for retrieving customers considered active by the application's business rules.

### Example SQL

```sql
CREATE OR REPLACE VIEW active_customers AS
SELECT
    customer_id,
    customer_name,
    email,
    phone,
    is_active
FROM customers
WHERE is_active = TRUE;
```

### Expected Benefits

- Provides a consistent source for active customer records.
- Avoids repeating the same active-customer filter in multiple queries.
- Makes customer list and reporting queries easier to maintain.
- Helps separate active records from inactive records.

## 3. Active Product View

The active product view provides a reusable query for retrieving products available according to the application's active-status rules.

### Example SQL

```sql
CREATE OR REPLACE VIEW active_products AS
SELECT
    product_id,
    product_name,
    price,
    is_active
FROM products
WHERE is_active = TRUE;
```

### Expected Benefits

- Provides a consistent way to retrieve active products.
- Reduces repeated filtering conditions.
- Supports product listing and selection screens.
- Makes it easier to maintain queries that should exclude inactive products.

## 4. Recommended Indexes

Indexes can improve query performance when frequently used columns appear in filtering, joining, or sorting operations.

The following are examples to evaluate against actual query patterns.

### 4.1 Customer Active Status Index

```sql
CREATE INDEX IF NOT EXISTS idx_customers_is_active
ON customers (is_active);
```

### 4.2 Product Active Status Index

```sql
CREATE INDEX IF NOT EXISTS idx_products_is_active
ON products (is_active);
```

### 4.3 Optional Partial Indexes

If the application frequently retrieves only active records, PostgreSQL partial indexes may be worth evaluating.

```sql
CREATE INDEX IF NOT EXISTS idx_customers_active_only
ON customers (customer_id)
WHERE is_active = TRUE;
```

```sql
CREATE INDEX IF NOT EXISTS idx_products_active_only
ON products (product_id)
WHERE is_active = TRUE;
```

These examples assume that `is_active` is a Boolean column. Confirm the actual status representation before applying them.

## 5. Query Examples

The views can be used by application queries without repeating their filtering conditions.

### Retrieve Active Customers

```sql
SELECT *
FROM active_customers
ORDER BY customer_name;
```

### Retrieve Active Products

```sql
SELECT *
FROM active_products
ORDER BY product_name;
```

### Count Active Customers

```sql
SELECT COUNT(*) AS active_customer_count
FROM active_customers;
```

### Count Active Products

```sql
SELECT COUNT(*) AS active_product_count
FROM active_products;
```

## 6. Performance Verification

Indexes should be evaluated using actual application queries and database statistics.

Example:

```sql
EXPLAIN ANALYZE
SELECT *
FROM active_customers
WHERE customer_id = 1;
```

```sql
EXPLAIN ANALYZE
SELECT *
FROM active_products
WHERE product_id = 1;
```

Review the execution plans and compare query performance before and after index creation.

Consider the following:

- Whether the query uses an index scan or sequential scan.
- Execution time and estimated row counts.
- Whether the index supports the actual filter and join conditions.
- Whether the index provides enough benefit to justify its storage and maintenance cost.

An index is not guaranteed to improve every query. PostgreSQL may choose a sequential scan when it estimates that this is more efficient.

## 7. Validation Checklist

### Database Views
- [ ] Confirm the customer table and column names.
- [ ] Confirm the product table and column names.
- [ ] Verify the actual definition of an active customer.
- [ ] Verify the actual definition of an active product.
- [ ] Create and test the active customer view.
- [ ] Create and test the active product view.
- [ ] Confirm inactive records are excluded when required.

### Indexes
- [ ] Review frequently executed customer queries.
- [ ] Review frequently executed product queries.
- [ ] Check for existing indexes before creating new ones.
- [ ] Evaluate whether status indexes are useful.
- [ ] Evaluate partial indexes where appropriate.
- [ ] Compare query plans and performance.
- [ ] Check for unnecessary duplicate indexes.

### Application Compatibility
- [ ] Confirm application queries can access the views.
- [ ] Verify expected results in customer screens.
- [ ] Verify expected results in product screens.
- [ ] Confirm database permissions allow intended access.
- [ ] Test behavior with both active and inactive records.

## 8. Maintenance Considerations

Database views and indexes should be reviewed as the application evolves.

- Update view definitions when relevant table structures change.
- Review indexes when query patterns change.
- Avoid creating indexes without a clear performance reason.
- Consider the additional storage and write overhead of indexes.
- Include view and index definitions in the project's database migration process.
- Ensure database permissions and row-level security policies remain appropriate.

## 9. Completion Criteria

The database work can be considered complete when:

- Active customer and product views have been created and validated.
- The views return records according to the application's business rules.
- Appropriate indexes have been evaluated and implemented.
- Query plans have been reviewed.
- Application screens can retrieve the expected records.
- Database permissions and security behavior have been checked.

## 10. Scope Note

This document provides supplementary documentation for Issue #49. The SQL statements are examples and are not confirmation of the exact database definitions currently deployed. Actual table structures, active-status rules, indexes, permissions, and performance results must be verified against the project database.

