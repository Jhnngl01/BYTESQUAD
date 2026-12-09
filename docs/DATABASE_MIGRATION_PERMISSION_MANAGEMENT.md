# Database Migration and Permission Management

## Overview

This document describes a controlled approach for managing database schema changes and database permissions in the ByteSquad application.

The goals are to make database changes repeatable, reviewable, and recoverable while ensuring that application users and database roles receive only the access they need.

> **Important:** This is a general implementation guide. Confirm the repository's actual database engine, migration framework, schema, role names, and deployment process before applying any commands. The examples are illustrative and are not verified against the live database.

## 1. Migration Management

Database schema changes should be stored as version-controlled migration files instead of being applied manually without a record.

A migration should:

- Have a unique, ordered version or timestamp.
- Describe one logical database change.
- Be reviewed before deployment.
- Be tested against a development or staging database.
- Be safe to run through the project's chosen migration tool.
- Include a rollback or recovery plan where practical.

Use the migration framework already adopted by the project. Do not introduce a second migration framework without team approval.

## 2. Suggested Migration Workflow

1. Review the current schema and existing migration history.
2. Create a migration using the repository's established naming convention.
3. Make the smallest necessary schema change.
4. Test the migration on a disposable or staging database.
5. Verify affected tables, constraints, indexes, and application queries.
6. Review permissions required by the application after the change.
7. Back up the database according to the team's backup procedure before production deployment.
8. Apply the migration through the approved deployment process.
9. Verify the application and database after deployment.
10. Record the migration version and deployment result.

## 3. Illustrative SQL Migration

The following example demonstrates a simple schema change. Replace the table and column names with confirmed project schema names.

```sql
BEGIN;

ALTER TABLE example_table
ADD COLUMN IF NOT EXISTS example_status TEXT;

COMMIT;
```

Do not copy this example into production as-is. Confirm that the target table exists, that the column is appropriate, and that the change is compatible with the running application.

For migrations involving data updates, large tables, constraints, or indexes, assess locking, execution time, and rollback behavior before deployment.

## 4. Permission Management Principles

Use role-based access control and the principle of least privilege.

- Separate application runtime access from database owner or administrator access.
- Grant only the operations required by each application role.
- Avoid using superuser or owner credentials in application configuration.
- Review permissions when responsibilities change.
- Remove access that is no longer required.
- Keep credentials in environment variables or an approved secrets manager.
- Never commit passwords, API keys, access tokens, or production connection strings.

## 5. Illustrative PostgreSQL Permissions

These examples are templates only. Confirm the actual database roles and schema names before use.

Grant read access:

```sql
GRANT USAGE ON SCHEMA public TO app_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_readonly;
```

Grant limited write access to a specific table:

```sql
GRANT SELECT, INSERT, UPDATE
ON TABLE public.example_table
TO app_writer;
```

For future tables created by a particular owner, default privileges may be configured:

```sql
ALTER DEFAULT PRIVILEGES FOR ROLE database_owner
IN SCHEMA public
GRANT SELECT ON TABLES TO app_readonly;
```

Default privileges apply to objects created by the specified role; they do not automatically change privileges on existing objects. Review sequence, function, and schema privileges separately where needed.

## 6. Application-Level Authorization

Database grants and application permissions serve different purposes.

- Database permissions control what a database connection can do.
- Application authorization controls what an authenticated user can do through the application.
- Enforce authorization on the server or database policy layer, not only by hiding frontend controls.
- If Row Level Security (RLS) is used, review policies for each relevant table and test access using the actual application role.
- Avoid granting broad table access to the application simply because the frontend needs to display a subset of records.

## 7. Validation and Testing

| Test | Expected result |
|---|---|
| Apply a migration to a test database | Migration completes successfully |
| Apply an already-recorded migration | Migration tool handles it without unintended duplicate changes |
| Application connects with its runtime role | Connection succeeds with only required privileges |
| Runtime role attempts an unauthorized operation | Database rejects it or application authorization blocks it |
| Authorized role performs an allowed operation | Operation succeeds |
| New table is created | Required grants/default privileges are verified |
| Migration deployment fails | Recovery procedure is documented and tested |

Also verify that existing application workflows still work after each migration.

## 8. Backup and Recovery

Before a production migration:

- Confirm that a recent backup exists.
- Confirm that the backup is usable and that restore steps are documented.
- Identify whether the migration is reversible.
- For destructive or data-transforming migrations, prepare a recovery plan.
- Do not assume that a database transaction alone can reverse every migration operation.
- Perform restore testing in a non-production environment.

## 9. Completion Checklist

- [ ] Identify the project's current migration framework.
- [ ] Review existing migration files and naming conventions.
- [ ] Confirm the target database engine and schema.
- [ ] Create and review the required migration.
- [ ] Test the migration in development or staging.
- [ ] Review database roles and grants.
- [ ] Verify application-level authorization and RLS policies, if used.
- [ ] Confirm backup and recovery procedures.
- [ ] Verify application behavior after migration.
- [ ] Document the migration version and deployment result.

## Notes

This guide does not assert that any migration or permission change has been applied. Implementation must be based on the actual ByteSquad schema, current permission model, and repository migration conventions. Do not run illustrative SQL against production without review and approval.