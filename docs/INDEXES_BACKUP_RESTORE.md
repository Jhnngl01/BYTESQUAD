# Database Indexes and Backup/Restore Procedures

## 1. Overview

This document describes the database indexing strategy and backup/restore procedures for the BYTESQUAD system.

The objectives are to improve database query performance, protect important application data, and provide a reliable recovery process in case of accidental data loss or database failure.

The procedures should be reviewed against the actual PostgreSQL and Supabase configuration used by the project.

## 2. Objectives

- Identify database columns that benefit from indexing.
- Improve frequently executed queries.
- Avoid unnecessary indexes that affect write performance.
- Establish a consistent database backup procedure.
- Provide documented restoration steps.
- Verify that backups contain the expected records.
- Test recovery procedures in a safe environment.

## 3. Database Indexing

### 3.1 Purpose of Indexes

Database indexes help PostgreSQL locate records without scanning an entire table in situations where an index is useful.

Indexes may improve:
- Search operations.
- Filtering using WHERE conditions.
- Joins between related tables.
- Sorting and ordering.
- Retrieval of frequently accessed records.

However, indexes require additional storage and can increase the cost of INSERT, UPDATE, and DELETE operations.

### 3.2 Recommended Areas for Review

The following areas should be evaluated using actual query patterns and execution plans.

| Table or Area | Candidate Columns | Purpose |
|---|---|---|
| User | User ID, email | Account lookup and authentication-related queries |
| Product | Product code, visibility | Product lookup and storefront filtering |
| Customer | Customer ID | Customer record retrieval |
| Sales | Sales ID, transaction date | Transaction lookup and date filtering |
| Sales Details | Sales ID, product code | Related sales record retrieval |
| Payments | Sales ID, payment date | Payment history and transaction lookup |
| Audit Log | User ID, action, timestamp | Audit record filtering |
| Price History | Product code, effective date | Historical price retrieval |

These are candidate areas, not confirmed requirements. Existing primary keys, unique constraints, foreign keys, and indexes must be checked before creating additional indexes.

### 3.3 Index Selection Guidelines

Before creating an index:

1. Identify a frequently executed query.
2. Review its WHERE, JOIN, and ORDER BY conditions.
3. Inspect the query execution plan.
4. Check whether an appropriate index already exists.
5. Evaluate the expected performance improvement.
6. Consider the additional storage and write overhead.
7. Test the index in a development environment.

### 3.4 Illustrative SQL

The following examples demonstrate index creation. Replace table and column names with the actual database schema.

```sql
-- Example: Sales lookup by transaction date
CREATE INDEX IF NOT EXISTS idx_sales_transaction_date
ON sales (transaction_date);

-- Example: Payment lookup by sales transaction
CREATE INDEX IF NOT EXISTS idx_payments_sale_id
ON payments (sale_id);

-- Example: Audit records by user and timestamp
CREATE INDEX IF NOT EXISTS idx_audit_log_user_timestamp
ON audit_log (user_id, created_at DESC);
```

Do not execute these examples without verifying the actual tables, columns, and existing indexes.

### 3.5 Verify Existing Indexes

Use PostgreSQL to inspect indexes:

```sql
SELECT
    schemaname,
    tablename,
    indexname,
    indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;
```

### 3.6 Review Query Performance

Use `EXPLAIN` to inspect query execution plans:

```sql
EXPLAIN
SELECT *
FROM sales
WHERE transaction_date >= DATE '2026-01-01';
```

Use `EXPLAIN (ANALYZE, BUFFERS)` only when it is safe to execute the query, since `ANALYZE` actually runs it.

## 4. Database Backup Strategy

### 4.1 Purpose

Backups provide a recoverable copy of database information in case of:

- Accidental deletion.
- Incorrect database updates.
- Database corruption.
- Failed migrations.
- Unexpected system failures.

### 4.2 Backup Requirements

A backup procedure should:

- Capture the required database objects and records.
- Use a secure destination.
- Protect database credentials.
- Include a timestamp in the backup filename.
- Record the backup completion status.
- Verify that the resulting backup file is valid.
- Keep backup copies separate from the production database.

### 4.3 PostgreSQL Backup Using pg_dump

For a PostgreSQL database, the custom archive format is suitable for restoration using `pg_restore`.

Example PowerShell command:

```powershell
$env:PGPASSWORD = Read-Host "Enter database password"

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$backupFile = "BYTESQUAD_backup_$timestamp.dump"

pg_dump `
  --host="<DATABASE_HOST>" `
  --port="5432" `
  --username="<DATABASE_USER>" `
  --dbname="postgres" `
  --format=custom `
  --no-owner `
  --no-privileges `
  --file="$backupFile"

Remove-Item Env:PGPASSWORD
```

Replace the connection placeholders with the correct database connection details.

Do not place database passwords directly in scripts or commit them to GitHub.

### 4.4 Backup Verification

After creating a backup:

```powershell
pg_restore --list BYTESQUAD_backup_<TIMESTAMP>.dump
```

Verify that:

- The backup file exists.
- The file is not empty.
- The archive can be read.
- Expected tables and database objects appear in the archive.
- The backup is stored in the intended secure location.

A readable archive alone does not prove that the database can be fully restored.

## 5. Database Restore Strategy

### 5.1 Purpose

The restore procedure should recover database information from a previously created backup.

Restoration should be tested in a separate development or recovery database before considering production recovery.

### 5.2 Restore Requirements

Before restoring:

1. Identify the correct backup file.
2. Confirm the target database.
3. Verify that the backup is readable.
4. Ensure the target environment is appropriate.
5. Obtain the required authorization.
6. Protect any existing data in the target database.

### 5.3 PostgreSQL Restore Using pg_restore

Example command:

```powershell
$env:PGPASSWORD = Read-Host "Enter target database password"

pg_restore `
  --host="<DATABASE_HOST>" `
  --port="5432" `
  --username="<DATABASE_USER>" `
  --dbname="postgres" `
  --clean `
  --if-exists `
  --no-owner `
  --no-privileges `
  BYTESQUAD_backup_<TIMESTAMP>.dump

Remove-Item Env:PGPASSWORD
```

**Warning:** The `--clean` option drops database objects before recreating them. Never run this against a production database without an approved recovery plan and verified backup.

The restore account must have sufficient privileges. Ownership, grants, extensions, and other environment-specific objects may require separate handling.

## 6. Supabase-Specific Considerations

BYTESQUAD uses Supabase, so backup and recovery procedures should account for Supabase-managed services.

Important considerations:

- Confirm the correct Supabase project and database connection.
- Use the appropriate database credentials.
- Review the available Supabase backup and recovery options for the project's plan.
- Protect database connection strings and access tokens.
- Verify Row Level Security policies after restoration.
- Review database functions, triggers, views, and indexes.
- Check authentication configuration and related dependencies.
- Consider Storage objects separately from PostgreSQL records.
- Confirm that external services and environment variables are configured correctly.

A PostgreSQL database dump does not automatically constitute a complete backup of every Supabase service, such as Storage files or all authentication and platform configuration.

Use the project's approved Supabase backup strategy for complete recovery requirements.

## 7. Backup and Restore Testing

Testing should be performed in a separate development or recovery environment.

| Test ID | Scenario | Expected Result |
|---|---|---|
| DB-BACKUP-01 | Create a database backup | Backup file is generated |
| DB-BACKUP-02 | Inspect the backup archive | Archive contents can be listed |
| DB-BACKUP-03 | Verify backup file integrity | File is readable and valid |
| DB-RESTORE-01 | Restore backup to test database | Restoration completes successfully |
| DB-RESTORE-02 | Compare restored table records | Expected records are present |
| DB-RESTORE-03 | Verify database indexes | Required indexes exist |
| DB-RESTORE-04 | Verify database functions and triggers | Required objects are available |
| DB-RESTORE-05 | Verify Row Level Security | Expected policies are present and effective |
| DB-RESTORE-06 | Test application connectivity | Application can connect to restored database |
| DB-RESTORE-07 | Test important application workflows | Core operations function correctly |

## 8. Post-Restoration Verification

After restoring a backup, verify:

- [ ] Expected tables exist.
- [ ] Important records are present.
- [ ] Primary and foreign key constraints exist.
- [ ] Required indexes exist.
- [ ] Views and database functions are available.
- [ ] Triggers are configured correctly.
- [ ] Row Level Security policies are present.
- [ ] Database permissions are correct.
- [ ] Application connectivity works.
- [ ] Important application workflows have been tested.
- [ ] Related Supabase services have been checked.

## 9. Security and Storage

Database backups may contain sensitive business and customer information.

The team should:

- Store backups in an access-controlled location.
- Encrypt backups when stored or transferred.
- Avoid committing backup files to GitHub.
- Keep credentials outside source code.
- Restrict restoration access to authorized personnel.
- Establish a backup retention policy.
- Securely dispose of expired backup copies.
- Maintain separate recovery copies where appropriate.

## 10. Backup and Recovery Records

Record each backup and restoration operation.

| Field | Description |
|---|---|
| Backup ID | Unique backup reference |
| Date and Time | When the operation occurred |
| Database | Database or project identifier |
| Backup File | Name of the generated archive |
| Operation | Backup or Restore |
| Result | Success or Failure |
| Verified By | Person responsible for verification |
| Remarks | Errors or additional details |

## 11. Verification Results

Complete this section after executing the actual backup and restore procedures.

| Test | Actual Result | Status | Remarks |
|---|---|---|---|
| Backup creation | Pending verification | Pending | |
| Archive inspection | Pending verification | Pending | |
| Backup integrity | Pending verification | Pending | |
| Test database restoration | Pending verification | Pending | |
| Record comparison | Pending verification | Pending | |
| Index verification | Pending verification | Pending | |
| RLS verification | Pending verification | Pending | |
| Application connectivity | Pending verification | Pending | |

Do not mark a procedure as successful until it has been executed and verified.

## 12. Acceptance Criteria

- [ ] Existing database indexes have been reviewed.
- [ ] Necessary index improvements have been identified.
- [ ] Index definitions have been checked against the actual schema.
- [ ] Query performance has been evaluated.
- [ ] Database backup procedure is documented.
- [ ] Database restore procedure is documented.
- [ ] Backup archive integrity can be checked.
- [ ] Restoration has been tested in a separate environment.
- [ ] Restored records have been verified.
- [ ] Indexes and database objects have been checked after restoration.
- [ ] Supabase-specific recovery considerations have been reviewed.
- [ ] Backup security and retention requirements are documented.

## 13. Conclusion

Database indexing and backup/restore procedures are important parts of maintaining the reliability and performance of BYTESQUAD.

Indexes should be selected based on actual query patterns and performance measurements. Backups should be created securely and restoration procedures should be tested regularly.

The final implementation must be validated against the actual PostgreSQL and Supabase environment before being used for production operations.

---

**Project:** BYTESQUAD  
**Issue:** #143  
**Document:** Indexes and Backup/Restore Script  
**Category:** Database Performance and Recovery Documentation