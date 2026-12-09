













App User to Employee Relationship
Overview
The app_user.empno field should reference the corresponding employee record. This relationship associates each application account with its employee information and helps maintain referential integrity.

Objective
Connect app_user.empno to the employee table.
Prevent application accounts from referencing nonexistent employees.
Define safe behavior when referenced employee records are updated or deleted.
Support reliable retrieval of employee information through application accounts.
1. Confirm the Database Schema
Before changing the database, confirm:

The actual employee table name.
The employee number column name and data type.
Whether the employee number is a primary key or has a unique constraint.
Whether app_user.empno is nullable.
Whether the business rules allow multiple accounts for one employee.
The examples below assume the employee table is named employee and its key is empno. Adjust them to match the actual schema.

2. Find Unmatched Account References
Run this query before adding a foreign key:

SELECT au.empno
FROM app_user AS au
LEFT JOIN employee AS e
    ON e.empno = au.empno
WHERE au.empno IS NOT NULL
  AND e.empno IS NULL;
Resolve any returned rows before applying the constraint. Do not delete or rewrite account records without confirming the correct employee mapping.

3. Add the Foreign Key
Illustrative PostgreSQL migration:

ALTER TABLE app_user
ADD CONSTRAINT fk_app_user_employee
FOREIGN KEY (empno)
REFERENCES employee(empno);
The referenced employee.empno column must be a primary key or have a unique constraint, and the two columns must have compatible data types.

The default NO ACTION behavior prevents deleting an employee while a referencing account exists. Choose ON DELETE or ON UPDATE behavior only after confirming the application's data-retention and account-lifecycle rules. Avoid CASCADE unless deleting an employee is explicitly intended to delete the associated account.

4. Consider Account Cardinality
If the business rule is one application account per employee, consider enforcing uniqueness:

CREATE UNIQUE INDEX uq_app_user_empno
ON app_user(empno)
WHERE empno IS NOT NULL;
Do not add this index if multiple accounts per employee are valid. Check for existing duplicates first.

5. Indexing
A foreign key does not automatically create an index on the referencing column in PostgreSQL. If account-to-employee lookups or parent-row updates/deletes need it, consider:

CREATE INDEX idx_app_user_empno
ON app_user(empno);
If the unique index in Section 4 is created, it may already serve the lookup requirement; avoid redundant indexes.

6. Example Employee Lookup
Illustrative query:

SELECT
    au.empno,
    e.*
FROM app_user AS au
JOIN employee AS e
    ON e.empno = au.empno;
Select only the employee fields the application actually needs rather than exposing every column.

7. Validation and Testing
Test	Expected result
Link an account to an existing employee	Allowed
Link an account to a nonexistent employee	Rejected by the foreign key
Insert an account with empno = NULL	Depends on the column's nullability and business rules
Delete an employee referenced by an account	Rejected under the default NO ACTION behavior
Create a second account for the same employee	Depends on the one-account-per-employee rule
Query an account's employee information	Returns the matching employee
8. Security and Application Considerations
Restrict changes to account-to-employee relationships to authorized roles.
Apply appropriate Row Level Security (RLS) policies where required.
Do not rely on frontend validation alone; enforce referential integrity in the database.
Avoid exposing sensitive employee fields through account lookup endpoints.
Keep database credentials and sensitive account information out of source code.
9. Completion Checklist
Confirm actual table and column names.
Verify compatible data types and referenced-key uniqueness.
Check for unmatched employee references.
Check duplicate account-to-employee mappings.
Confirm whether one or multiple accounts per employee are allowed.
Add and verify the foreign key.
Review indexing requirements.
Test valid and invalid references.
Verify application queries, permissions, and RLS behavior.
Note
This document provides an implementation guide. The SQL is illustrative and has not been verified against the repository's live database schema. Review the existing migrations and test the changes in a development or staging database before applying them to production.