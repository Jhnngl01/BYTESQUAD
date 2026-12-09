# Job History Validation – No Duplicate Effective Dates

## 1. Overview

This document describes validation rules for employee job history records in the BYTESQUAD system.

The objective is to prevent employees from having multiple job history records with the same effective start date and ensure that new records follow valid date rules before being saved.

**Database:** PostgreSQL / Supabase

**Important:** The SQL examples assume a table named `employee_job_history` with `employee_id`, `start_date`, and `end_date` columns. Confirm the actual database schema before applying these examples.

## 2. Objectives

- Prevent duplicate effective dates for the same employee.
- Validate job history start and end dates.
- Prevent invalid date ranges.
- Identify existing duplicate records.
- Enforce validation at the database level.
- Ensure that invalid job history records cannot be saved.

## 3. Validation Rules

The following rules are recommended:

| Rule | Description |
|---|---|
| Required Employee | Every job history record must reference a valid employee. |
| Required Start Date | Every job history record must have an effective start date. |
| No Duplicate Effective Dates | An employee cannot have multiple records with the same start date. |
| Valid Date Range | The end date cannot be earlier than the start date. |
| Current Job History | A NULL end date represents an ongoing assignment, if this matches the application's business rules. |
| Historical Records | Previous assignments should retain their original effective dates. |

## 4. Check Existing Duplicate Effective Dates

Before adding a unique constraint, identify existing duplicate records.

```sql
SELECT
    employee_id,
    start_date,
    COUNT(*) AS duplicate_count
FROM public.employee_job_history
GROUP BY
    employee_id,
    start_date
HAVING COUNT(*) > 1
ORDER BY
    employee_id,
    start_date;
```

This query identifies employees who have more than one job history record with the same effective start date.

Existing duplicates should be reviewed and corrected before applying the uniqueness rule. Do not automatically delete records because they may contain important employment history.

## 5. Prevent Duplicate Effective Dates

Create a unique index to prevent duplicate start dates for the same employee.

```sql
CREATE UNIQUE INDEX IF NOT EXISTS
    uq_employee_job_history_employee_start_date
ON public.employee_job_history (
    employee_id,
    start_date
);
```

This ensures that the same employee cannot have two job history records with an identical start date.

Different employees may still have records with the same start date.

**Note:** `CREATE UNIQUE INDEX IF NOT EXISTS` does not guarantee that an existing index with the same name has the correct definition. Inspect existing indexes before applying the statement.

## 6. Validate Job History Date Ranges

A job history record should not have an end date earlier than its start date.

The following constraint enforces that rule:

```sql
ALTER TABLE public.employee_job_history
ADD CONSTRAINT chk_employee_job_history_valid_dates
CHECK (
    end_date IS NULL
    OR end_date >= start_date
);
```

This example allows an end date equal to the start date. If the business requires the end date to be strictly later, change the comparison to `end_date > start_date`.

The constraint assumes that `start_date` is already required and non-null.

## 7. Validate Required Start Dates

If the existing column allows NULL values, inspect the records first:

```sql
SELECT *
FROM public.employee_job_history
WHERE start_date IS NULL;
```

After correcting any invalid records, enforce the requirement:

```sql
ALTER TABLE public.employee_job_history
ALTER COLUMN start_date SET NOT NULL;
```

Only apply this change after confirming that all existing records have valid start dates.

## 8. Application-Level Validation

The application should validate the record before submitting it to Supabase.

Recommended validation sequence:

1. Confirm that an employee has been selected.
2. Confirm that the effective start date is provided.
3. Check whether the same employee already has a record with that start date.
4. Verify that the end date is not earlier than the start date.
5. Display a clear validation message if any rule fails.
6. Submit the record only after validation succeeds.
7. Handle database constraint errors because another request may create a duplicate at the same time.

Example duplicate check:

```sql
SELECT EXISTS (
    SELECT 1
    FROM public.employee_job_history
    WHERE employee_id = $1
      AND start_date = $2
) AS duplicate_exists;
```

The database unique index remains the final protection against duplicate records. Application-level checks alone are not sufficient because simultaneous requests can bypass a preliminary check.

## 9. Example Validation Messages

| Condition | Suggested Message |
|---|---|
| Missing employee | Please select an employee. |
| Missing start date | Effective start date is required. |
| Duplicate effective date | This employee already has a job history record with this effective date. |
| Invalid date range | End date cannot be earlier than start date. |
| Database validation failure | Unable to save the job history record. Please review the entered information. |

## 10. Verification Queries

### 10.1 Check for Remaining Duplicates

```sql
SELECT
    employee_id,
    start_date,
    COUNT(*) AS duplicate_count
FROM public.employee_job_history
GROUP BY employee_id, start_date
HAVING COUNT(*) > 1;
```

Expected result: no rows.

### 10.2 Check for Invalid Date Ranges

```sql
SELECT
    job_history_id,
    employee_id,
    start_date,
    end_date
FROM public.employee_job_history
WHERE end_date < start_date;
```

Expected result: no rows.

### 10.3 Inspect Validation Index

```sql
SELECT
    indexname,
    indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'employee_job_history';
```

### 10.4 Inspect Table Constraints

```sql
SELECT
    constraint_name,
    constraint_type
FROM information_schema.table_constraints
WHERE table_schema = 'public'
  AND table_name = 'employee_job_history'
ORDER BY constraint_name;
```

## 11. Test Scenarios

| Test Scenario | Expected Result |
|---|---|
| Insert a valid job history record | Accepted |
| Insert another record for the same employee and start date | Rejected |
| Insert a record for another employee with the same start date | Accepted |
| Insert a record with an end date earlier than the start date | Rejected |
| Insert a record without a start date | Rejected |
| Insert a current assignment with a NULL end date | Accepted, if supported by business rules |

## 12. Supabase Security Considerations

- Keep database constraints active regardless of application permissions.
- Apply appropriate Row Level Security policies.
- Ensure users have permission to insert or update job history records.
- Do not rely on client-side validation for data integrity.
- Test validation using the actual application roles.
- Avoid exposing sensitive employee information in error messages.

## 13. Verification Checklist

- [ ] Actual job history table and column names have been confirmed.
- [ ] Existing duplicate effective dates have been identified.
- [ ] Existing duplicate records have been reviewed.
- [ ] Unique employee and effective-date enforcement has been applied.
- [ ] Start dates are required.
- [ ] Invalid date ranges are rejected.
- [ ] Application-level validation is implemented.
- [ ] Database constraint errors are handled correctly.
- [ ] Valid job history records can still be saved.
- [ ] Duplicate records are rejected.
- [ ] Supabase permissions have been checked.
- [ ] All validation test scenarios have been performed.

## 14. Expected Outcome

The validation rules should protect employee job history records from duplicate effective dates and invalid date ranges.

By enforcing these rules at both the application and database levels, BYTESQUAD can maintain more accurate and consistent employee employment records.

## 15. Verification Notes

This document provides SQL examples, validation requirements, and testing procedures.

The examples have not been executed against the live BYTESQUAD database. Actual schema details, existing records, constraints, application behavior, and database permissions must be verified before considering the validation implementation complete.