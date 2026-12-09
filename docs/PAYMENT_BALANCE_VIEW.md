# Payment Balance View

## 1. Overview

This document describes the proposed database view for displaying payment information and the remaining balance associated with each transaction in the BYTESQUAD system.

The purpose of this view is to provide a consistent way to monitor payment records and determine how much remains unpaid for a transaction.

The view should help authorized users review payment activity and monitor customer account balances.

## 2. Objectives

- Display payment information in an organized format.
- Show the amount paid for each transaction.
- Calculate the remaining balance accurately.
- Support customer account monitoring.
- Avoid inconsistent balance calculations across different application screens.
- Preserve the accuracy of existing payment records.

## 3. Required Information

The proposed view should contain the following information, subject to the existing database schema.

| Field | Description |
|---|---|
| Transaction ID | Unique sales transaction identifier |
| Customer ID | Customer associated with the transaction |
| Customer Name | Customer name, if available |
| Transaction Date | Date of the sales transaction |
| Total Amount | Total amount due for the transaction |
| Total Paid | Sum of valid payments associated with the transaction |
| Remaining Balance | Amount still unpaid |
| Payment Status | Current payment status |

The actual column names and data types must match the existing BYTESQUAD database.

## 4. Balance Calculation

The remaining balance should be calculated using:

**Remaining Balance = Total Amount - Total Valid Payments**

Example:

| Transaction | Total Amount | Total Paid | Remaining Balance |
|---|---:|---:|---:|
| SALE-001 | 1,000.00 | 1,000.00 | 0.00 |
| SALE-002 | 2,500.00 | 1,500.00 | 1,000.00 |
| SALE-003 | 3,000.00 | 0.00 | 3,000.00 |

These are illustrative values.

### 4.1 Payment Status

Suggested payment statuses:

| Condition | Suggested Status |
|---|---|
| Total paid is zero | Unpaid |
| Total paid is greater than zero but below total amount | Partially Paid |
| Total paid equals total amount | Paid |
| Total paid exceeds total amount | Overpaid or Exception |

The application should follow the existing payment rules when determining the actual status.

## 5. Database View Requirements

The database view should:

- Connect sales transactions with their associated payment records.
- Aggregate valid payments per transaction.
- Calculate the remaining balance.
- Avoid duplicate sales records caused by joining multiple payment rows.
- Handle transactions without payment records.
- Exclude voided or reversed payments from the valid payment total, according to the application's rules.
- Preserve accurate transaction and customer information.

## 6. Illustrative SQL Implementation

The following SQL demonstrates the intended structure.

**Important:** This is a reference example, not a verified production migration. Confirm the actual table names, columns, payment statuses, and relationships before using it.

```sql
CREATE OR REPLACE VIEW payment_balance_view AS
WITH payment_totals AS (
    SELECT
        sale_id,
        SUM(amount) AS total_paid
    FROM payments
    WHERE status = 'completed'
    GROUP BY sale_id
)
SELECT
    s.sale_id,
    s.customer_id,
    s.transaction_date,
    s.total_amount,
    COALESCE(p.total_paid, 0) AS total_paid,
    GREATEST(
        s.total_amount - COALESCE(p.total_paid, 0),
        0
    ) AS remaining_balance,
    CASE
        WHEN COALESCE(p.total_paid, 0) = 0
            THEN 'Unpaid'
        WHEN p.total_paid < s.total_amount
            THEN 'Partially Paid'
        WHEN p.total_paid = s.total_amount
            THEN 'Paid'
        ELSE 'Overpaid'
    END AS payment_status
FROM sales s
LEFT JOIN payment_totals p
    ON p.sale_id = s.sale_id;
```

### SQL Implementation Notes

- Replace `sales`, `payments`, and their columns with the actual database objects.
- Confirm which payment statuses count as valid.
- Ensure the payment amount uses an appropriate numeric or decimal type.
- Use `COALESCE` to handle transactions without payments.
- Review how refunds, reversals, and overpayments should affect balances.
- Do not silently hide overpayments when calculating or reporting financial totals.
- Ensure the view does not expose information to unauthorized users.

## 7. Sample Queries

### 7.1 View All Payment Balances

```sql
SELECT *
FROM payment_balance_view;
```

### 7.2 View a Specific Transaction

```sql
SELECT *
FROM payment_balance_view
WHERE sale_id = :sale_id;
```

### 7.3 View Transactions with Outstanding Balances

```sql
SELECT *
FROM payment_balance_view
WHERE remaining_balance > 0;
```

### 7.4 View Fully Paid Transactions

```sql
SELECT *
FROM payment_balance_view
WHERE payment_status = 'Paid';
```

These examples should be adjusted to the actual view definition and database naming conventions.

## 8. Data Integrity Requirements

The view must produce accurate results even when:

- A transaction has no payment records.
- A transaction has multiple payment records.
- A payment is reversed or voided.
- A transaction has been partially paid.
- A payment amount changes through an authorized correction.
- A transaction has an overpayment.

The view should calculate its results from the underlying records rather than maintaining a separate manually updated balance.

## 9. Security and Access Control

- Restrict access to payment information according to existing application permissions.
- Ensure users cannot access customer financial information without authorization.
- Apply appropriate database grants.
- Avoid exposing sensitive customer information unnecessarily.
- Keep payment records protected from unauthorized modifications.
- Use existing backend authorization checks when displaying the view.

A database view does not automatically guarantee that every user is authorized to access its contents.

## 10. Testing Scenarios

Use a development or test database with controlled records.

| Test ID | Scenario | Expected Result |
|---|---|---|
| BAL-01 | Transaction has no payments | Remaining balance equals total amount |
| BAL-02 | Transaction is fully paid | Remaining balance equals zero |
| BAL-03 | Transaction is partially paid | Remaining balance is calculated correctly |
| BAL-04 | Transaction has multiple payments | Valid payments are aggregated |
| BAL-05 | Transaction has a reversed payment | Reversed payment is excluded according to business rules |
| BAL-06 | Transaction has a voided payment | Voided payment is excluded |
| BAL-07 | Transaction has an overpayment | Overpayment is identified correctly |
| BAL-08 | Transaction does not exist | No matching record is returned |
| BAL-09 | Payment record is updated | View reflects the updated payment information |
| BAL-10 | Unauthorized user queries the view | Access is denied |

## 11. Verification Results

Complete this section after testing the actual database view.

| Test ID | Actual Result | Status | Remarks |
|---|---|---|---|
| BAL-01 | Pending verification | Pending | |
| BAL-02 | Pending verification | Pending | |
| BAL-03 | Pending verification | Pending | |
| BAL-04 | Pending verification | Pending | |
| BAL-05 | Pending verification | Pending | |
| BAL-06 | Pending verification | Pending | |
| BAL-07 | Pending verification | Pending | |
| BAL-08 | Pending verification | Pending | |
| BAL-09 | Pending verification | Pending | |
| BAL-10 | Pending verification | Pending | |

## 12. Acceptance Criteria

- [ ] Payment information is available through the database view.
- [ ] Transaction identifiers are displayed correctly.
- [ ] Customer information is associated with the correct transaction.
- [ ] Total payment amounts are aggregated correctly.
- [ ] Remaining balances are calculated accurately.
- [ ] Transactions without payments are handled correctly.
- [ ] Multiple payment records do not duplicate transaction rows.
- [ ] Reversed and voided payments follow the approved business rules.
- [ ] Overpayments are handled correctly.
- [ ] Database access permissions are reviewed.
- [ ] Verification results are documented.

## 13. Conclusion

The Payment Balance View is intended to provide a consistent source of payment and outstanding balance information for BYTESQUAD.

By calculating valid payments and remaining balances from the underlying transaction records, the view can support accurate customer account monitoring and payment tracking.

The final implementation must be checked against the existing database schema and approved financial business rules before being used in production.

---

**Project:** BYTESQUAD  
**Issue:** #145  
**Document:** Payment Balance View  
**Category:** Database and Payment Management Documentation