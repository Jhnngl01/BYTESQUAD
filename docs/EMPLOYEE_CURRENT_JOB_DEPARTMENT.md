# Employee Current Job and Department – Views and Queries

## 1. Overview

This document provides SQL templates for retrieving an employee's current job position and assigned department.

The objective is to ensure that the information displayed by the BYTESQUAD system reflects the latest valid employment records rather than outdated job assignments.

**Database:** PostgreSQL / Supabase

**Important:** The table and column names below are illustrative. Verify the actual BYTESQUAD database schema and relationships before executing these queries.

## 2. Objectives

- Retrieve an employee's current job position.
- Display the department assigned to each employee.
- Use the latest valid employment record.
- Prevent outdated job assignments from appearing as current.
- Provide reusable database views and queries.
- Verify that employee information is accurate.

## 3. Assumed Database Structure

The examples use the following hypothetical tables:

| Table | Example Columns |
|---|---|
| employees | employee_id, first_name, last_name, email |
| employee_job_history | job_history_id, employee_id, job_title, department_id, start_date, end_date |
| departments | department_id, department_name |

The examples assume that:
- `employee_job_history` stores employee job assignments.
- `end_date IS NULL` identifies a current assignment.
- `start_date` determines which assignment is the latest.
- `department_id` connects job history to departments.

Confirm these assumptions against the actual schema before implementation.

## 4. Create Current Employee Job and Department View

The following view retrieves the latest current job assignment for each employee.

```sql
CREATE OR REPLACE VIEW public.v_employee_current_job_department AS
SELECT
    e.employee_id,
    e.first_name,
    e.last_name,
    e.email,
    latest.job_history_id,
    latest.job_title,
    latest.department_id,
    d.department_name,
    latest.start_date AS job_start_date
FROM public.employees AS e
LEFT JOIN LATERAL (
    SELECT
        jh.job_history_id,
        jh.job_title,
        jh.department_id,
        jh.start_date
    FROM public.employee_job_history AS jh
    WHERE jh.employee_id = e.employee_id
      AND jh.end_date IS NULL
    ORDER BY
        jh.start_date DESC,
        jh.job_history_id DESC
    LIMIT 1
) AS latest ON TRUE
LEFT JOIN public.departments AS d
    ON d.department_id = latest.department_id;
```

### Explanation

- `LEFT JOIN LATERAL` retrieves the latest current assignment for each employee.
- `end_date IS NULL` filters out previous assignments.
- `ORDER BY start_date DESC` prioritizes the most recent assignment.
- `job_history_id DESC` provides a deterministic tie-breaker.
- `LEFT JOIN` keeps employees visible even if they do not have a current job history record.

## 5. Retrieve All Employees and Their Current Assignments

```sql
SELECT
    employee_id,
    first_name,
    last_name,
    email,
    job_title,
    department_name,
    job_start_date
FROM public.v_employee_current_job_department
ORDER BY last_name, first_name;
```

This query retrieves the current job and department information for all employees.

## 6. Retrieve One Employee's Current Job and Department

Use a parameterized query to retrieve a specific employee.

```sql
SELECT
    employee_id,
    first_name,
    last_name,
    job_title,
    department_name,
    job_start_date
FROM public.v_employee_current_job_department
WHERE employee_id = $1;
```

Parameter:

- `$1` – Employee identifier.

## 7. Verify Latest Employment Records

The following query helps identify employees with more than one current assignment.

```sql
SELECT
    employee_id,
    COUNT(*) AS current_assignment_count
FROM public.employee_job_history
WHERE end_date IS NULL
GROUP BY employee_id
HAVING COUNT(*) > 1;
```

A result may indicate duplicate current assignments or a valid multiple-assignment arrangement. Review the business rules before treating these records as errors.

## 8. Verify Employee Records Without Current Assignments

```sql
SELECT
    e.employee_id,
    e.first_name,
    e.last_name
FROM public.employees AS e
LEFT JOIN public.employee_job_history AS jh
    ON jh.employee_id = e.employee_id
   AND jh.end_date IS NULL
WHERE jh.employee_id IS NULL
ORDER BY e.last_name, e.first_name;
```

This identifies employees without a current job history record.

## 9. Verify the Database View

Check whether the view exists:

```sql
SELECT
    table_schema,
    table_name
FROM information_schema.views
WHERE table_schema = 'public'
  AND table_name = 'v_employee_current_job_department';
```

Inspect its returned data:

```sql
SELECT *
FROM public.v_employee_current_job_department
LIMIT 20;
```

## 10. Supabase Security Considerations

When implementing the view in Supabase:

- Review the Row Level Security policies on the underlying tables.
- Ensure users can only access employee records permitted by their roles.
- Do not assume that a view automatically provides the same protection as querying an RLS-protected table directly.
- Consider PostgreSQL's `security_invoker` view option when supported by the database version and application requirements.
- Avoid exposing sensitive employee information to unauthorized users.
- Test access using the actual application roles.

For example, PostgreSQL versions supporting security-invoker views can use:

```sql
CREATE OR REPLACE VIEW public.v_employee_current_job_department
WITH (security_invoker = true)
AS
-- Insert the verified SELECT query here.
SELECT 1;
```

This is a configuration example, not a complete replacement for the view definition above.

## 11. Verification Checklist

- [ ] Actual employee table and columns have been confirmed.
- [ ] Actual job history table and columns have been confirmed.
- [ ] Department relationships have been confirmed.
- [ ] Current assignment rules have been verified.
- [ ] The database view has been created successfully.
- [ ] Employees with current assignments display the correct job.
- [ ] Employees display the correct department.
- [ ] Previous assignments are not displayed as current.
- [ ] Employees without current assignments remain visible.
- [ ] Multiple current assignments have been reviewed.
- [ ] Supabase access permissions have been tested.
- [ ] Application results match the database records.

## 12. Expected Outcome

The database view should provide a consistent source of current employee job and department information.

By selecting the latest valid employment record, the BYTESQUAD application can display updated employee assignments while avoiding outdated job history information.

## 13. Verification Notes

This document provides SQL implementation templates and verification procedures.

The example view has not been executed against the live BYTESQUAD database. Actual table names, relationships, current-assignment rules, database permissions, and query results must be confirmed before considering the implementation complete.
