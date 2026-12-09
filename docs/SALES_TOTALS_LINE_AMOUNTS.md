# Sales Totals and Line Amounts

## Overview

This document describes example database queries for calculating individual sales line amounts and the total amount of each sales transaction.

The purpose is to ensure that recorded product quantities and prices produce accurate line amounts and sales totals.

**Note:** The SQL examples use placeholder table and column names. Update them to match the actual database schema before execution.

## 1. Calculation Rules

A sales line amount is calculated using:

```text
Line Amount = Quantity × Unit Price
```

The total amount of a sale is calculated by adding all its line amounts:

```text
Sales Total = SUM(Line Amount)
```

For example:

| Product | Quantity | Unit Price | Line Amount |
|---|---:|---:|---:|
| Product A | 2 | 100.00 | 200.00 |
| Product B | 3 | 50.00 | 150.00 |
| Product C | 1 | 250.00 | 250.00 |
| **Total** | | | **600.00** |

## 2. Individual Line Amount Query

This example calculates the amount for every product recorded in a sale.

```sql
SELECT
    sd.sale_id,
    sd.product_id,
    sd.quantity,
    sd.unit_price,
    (sd.quantity * sd.unit_price) AS line_amount
FROM sale_details AS sd
ORDER BY sd.sale_id, sd.product_id;
```

The result displays the quantity, unit price, and calculated amount for each sales line.

## 3. Total Amount per Sale

This query groups the sales lines by transaction and calculates the total amount.

```sql
SELECT
    sd.sale_id,
    SUM(sd.quantity * sd.unit_price) AS total_amount
FROM sale_details AS sd
GROUP BY sd.sale_id
ORDER BY sd.sale_id;
```

Each result represents the combined amount of all line items belonging to one sale.

## 4. Sales Information with Line Amounts

This example combines the sales transaction information with its individual product amounts.

```sql
SELECT
    s.sale_id,
    sd.product_id,
    sd.quantity,
    sd.unit_price,
    (sd.quantity * sd.unit_price) AS line_amount
FROM sales AS s
INNER JOIN sale_details AS sd
    ON sd.sale_id = s.sale_id
ORDER BY s.sale_id, sd.product_id;
```

This query is useful when reviewing the products included in each transaction.

## 5. Sales Totals with Transaction Information

This example displays each sale and its calculated total, including transactions without recorded detail rows.

```sql
SELECT
    s.sale_id,
    COALESCE(
        SUM(sd.quantity * sd.unit_price),
        0
    ) AS total_amount
FROM sales AS s
LEFT JOIN sale_details AS sd
    ON sd.sale_id = s.sale_id
GROUP BY s.sale_id
ORDER BY s.sale_id;
```

The `LEFT JOIN` keeps sales records even when they have no associated line items. `COALESCE` displays zero instead of NULL when no line amounts exist.

## 6. Calculation Validation

The following checks can help identify invalid or inconsistent sales records.

### Check for invalid quantities or prices

```sql
SELECT
    sale_id,
    product_id,
    quantity,
    unit_price
FROM sale_details
WHERE quantity <= 0
   OR unit_price < 0;
```

### Compare stored line amounts with calculated amounts

If the database has a stored `line_amount` column, use this example to identify differences:

```sql
SELECT
    sale_id,
    product_id,
    quantity,
    unit_price,
    line_amount AS stored_amount,
    (quantity * unit_price) AS calculated_amount
FROM sale_details
WHERE line_amount <> (quantity * unit_price);
```

If the database does not store line amounts, this comparison should not be used. Calculate the amount from quantity and unit price instead.

### Identify sales without line items

```sql
SELECT
    s.sale_id
FROM sales AS s
LEFT JOIN sale_details AS sd
    ON sd.sale_id = s.sale_id
WHERE sd.sale_id IS NULL;
```

These transactions should be reviewed to determine whether they are valid empty records or incomplete sales.

## 7. Testing and Expected Results

The following cases should be checked when validating the calculations:

| Test Case | Expected Result |
|---|---|
| One product with quantity 1 | Line amount equals unit price |
| Multiple units of one product | Line amount equals quantity multiplied by price |
| Multiple products in one sale | Total equals the sum of all line amounts |
| Sale with no detail rows | Total displays as zero in the total query |
| Zero or negative quantity | Record is flagged for review |
| Negative unit price | Record is flagged for review |
| Stored amount differs from calculated amount | Record is flagged for review |

## 8. Accuracy Considerations

- Use appropriate decimal or numeric data types for monetary values.
- Avoid floating-point data types for financial calculations.
- Ensure quantities and unit prices are valid before calculating amounts.
- Use the recorded unit price for the transaction rather than assuming the current product price is the historical sale price.
- Apply rounding rules consistently if the application requires them.
- If discounts, taxes, or other adjustments are part of the actual sales process, include them according to the database's established calculation rules.
- Verify that each sale detail belongs to the correct sales transaction.

## 9. Conclusion

Sales totals and line amounts are important for accurate transaction records and financial reporting.

The example queries demonstrate how to calculate individual product amounts, summarize transaction totals, and identify records that may require validation.

The final queries should be aligned with the actual database structure and tested against existing sales records before being used in production.