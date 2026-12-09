# S4-DBA-03 – Report Queries Documentation

## 1. Overview

This document provides SQL query templates for the reporting requirements of the BYTESQUAD system.

The queries cover master lists, employee records, employee job history, and top-performing customers, products, and sales.

They also support report filtering through date ranges and Top N limits.

**Database:** PostgreSQL / Supabase

**Important:** The table and column names in these examples are illustrative. Verify them against the actual BYTESQUAD database schema before executing or integrating the queries.

## 2. Reporting Requirements

The reporting module should support the following reports:

| Report | Required Information |
|---|---|
| Master Lists | Complete lists of employees, customers, and products. |
| Active Employees | Employees currently marked as active. |
| All Employees | All employee records regardless of status. |
| Employee Job History | Previous and current employee job assignments. |
| Top Customers | Customers ranked by total purchases. |
| Top Products | Products ranked by quantity sold or sales amount. |
| Top Sales | Sales transactions ranked by total amount. |

## 3. Master List Queries

### 3.1 Employee Master List

Retrieves all employee records.

```sql
SELECT
    employee_id,
    first_name,
    last_name,
    email,
    is_active
FROM employees
ORDER BY last_name, first_name;
```

### 3.2 Customer Master List

Retrieves all customer records.

```sql
SELECT
    customer_id,
    customer_name,
    email,
    contact_number
FROM customers
ORDER BY customer_name;
```

### 3.3 Product Master List

Retrieves all product records.

```sql
SELECT
    product_id,
    product_name,
    price,
    stock_quantity
FROM products
ORDER BY product_name;
```

## 4. Employee Reports

### 4.1 Active Employees

Returns employees whose active status is true.

```sql
SELECT
    employee_id,
    first_name,
    last_name,
    email,
    is_active
FROM employees
WHERE is_active = TRUE
ORDER BY last_name, first_name;
```

### 4.2 All Employees

Returns every employee, including inactive records.

```sql
SELECT
    employee_id,
    first_name,
    last_name,
    email,
    is_active
FROM employees
ORDER BY last_name, first_name;
```

## 5. Employee Job History

Retrieves an employee's job history, including previous and current assignments.

```sql
SELECT
    jh.job_history_id,
    jh.employee_id,
    e.first_name,
    e.last_name,
    jh.job_title,
    jh.start_date,
    jh.end_date
FROM employee_job_history AS jh
INNER JOIN employees AS e
    ON e.employee_id = jh.employee_id
ORDER BY
    e.last_name,
    jh.start_date DESC;
```

To retrieve the history of one employee:

```sql
SELECT
    job_history_id,
    employee_id,
    job_title,
    start_date,
    end_date
FROM employee_job_history
WHERE employee_id = $1
ORDER BY start_date DESC;
```

## 6. Top Customers Report

Ranks customers according to their total purchase amount within a selected date range.

```sql
SELECT
    c.customer_id,
    c.customer_name,
    COUNT(DISTINCT s.sale_id) AS total_transactions,
    SUM(si.quantity * si.unit_price) AS total_purchases
FROM customers AS c
INNER JOIN sales AS s
    ON s.customer_id = c.customer_id
INNER JOIN sale_items AS si
    ON si.sale_id = s.sale_id
WHERE s.sale_date >= $1
  AND s.sale_date < $2
GROUP BY
    c.customer_id,
    c.customer_name
ORDER BY
    total_purchases DESC
LIMIT $3;
```

Parameters:

- `$1` – Start date, inclusive.
- `$2` – End date, exclusive.
- `$3` – Maximum number of customers to return.

## 7. Top Products Report

Ranks products according to their total quantity sold.

```sql
SELECT
    p.product_id,
    p.product_name,
    SUM(si.quantity) AS total_quantity_sold,
    SUM(si.quantity * si.unit_price) AS total_sales
FROM products AS p
INNER JOIN sale_items AS si
    ON si.product_id = p.product_id
INNER JOIN sales AS s
    ON s.sale_id = si.sale_id
WHERE s.sale_date >= $1
  AND s.sale_date < $2
GROUP BY
    p.product_id,
    p.product_name
ORDER BY
    total_quantity_sold DESC,
    total_sales DESC
LIMIT $3;
```

Parameters:

- `$1` – Start date, inclusive.
- `$2` – End date, exclusive.
- `$3` – Maximum number of products to return.

## 8. Top Sales Report

Ranks individual sales transactions according to their total amount.

```sql
SELECT
    s.sale_id,
    s.customer_id,
    c.customer_name,
    s.sale_date,
    SUM(si.quantity * si.unit_price) AS total_amount
FROM sales AS s
INNER JOIN customers AS c
    ON c.customer_id = s.customer_id
INNER JOIN sale_items AS si
    ON si.sale_id = s.sale_id
WHERE s.sale_date >= $1
  AND s.sale_date < $2
GROUP BY
    s.sale_id,
    s.customer_id,
    c.customer_name,
    s.sale_date
ORDER BY
    total_amount DESC
LIMIT $3;
```

Parameters:

- `$1` – Start date, inclusive.
- `$2` – End date, exclusive.
- `$3` – Maximum number of sales to return.

## 9. Report Filter Guidelines

### Date Range Filtering

Use an inclusive start date and exclusive end date:

```sql
WHERE sale_date >= $1
  AND sale_date < $2
```

This approach handles timestamp values correctly and avoids excluding records from the final selected day.

### Top N Filtering

Use a parameterized `LIMIT` value:

```sql
ORDER BY total_amount DESC
LIMIT $3;
```

The application should validate that the requested Top N value is a positive integer and enforce a reasonable maximum.

### Sorting

Reports should use descending order for ranking results and consistent secondary sorting where necessary.

## 10. Performance and Data Accuracy

The following practices are recommended:

- Add indexes to frequently filtered date columns when query performance requires them.
- Index commonly used foreign keys.
- Avoid retrieving unnecessary columns.
- Use parameterized queries rather than constructing SQL from user input.
- Verify joins to prevent duplicate or inflated totals.
- Define whether cancelled, voided, or refunded transactions should be excluded.
- Confirm whether sales totals should include discounts, taxes, and other adjustments.
- Check that report date boundaries use the correct database timezone.

## 11. Verification Checklist

- [ ] Employee master list returns the expected records.
- [ ] Customer master list returns the expected records.
- [ ] Product master list returns the expected records.
- [ ] Active employee report excludes inactive employees.
- [ ] All employee report includes inactive employees.
- [ ] Employee job history returns the correct employee assignments.
- [ ] Top customers report ranks purchase totals correctly.
- [ ] Top products report ranks products correctly.
- [ ] Top sales report ranks transactions correctly.
- [ ] Date range filters return the correct records.
- [ ] Top N limits return no more than the requested number of results.
- [ ] Queries handle empty result sets.
- [ ] Queries have been checked against the actual database schema.

## 12. Security Considerations

- Use parameterized queries for all user-supplied filter values.
- Apply appropriate Supabase Row Level Security policies.
- Ensure users can only access records permitted by their assigned permissions.
- Do not expose sensitive employee or customer information to unauthorized users.
- Restrict report access according to the application's permission model.

## 13. Expected Outcome

The reporting queries should provide the BYTESQUAD application with a consistent foundation for generating employee, customer, product, and sales reports.

Date range filtering and Top N limits should allow users to retrieve relevant information without loading unnecessary records.

## 14. Verification Notes

This document contains SQL templates and reporting requirements. The example queries have not been verified against the live BYTESQUAD database schema or executed against Supabase.

Before implementation, confirm the actual table names, column names, relationships, sales calculation rules, transaction status rules, and access policies.

Record the results of query testing in the verification checklist before considering the reporting requirements complete.