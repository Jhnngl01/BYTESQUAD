# Search Performance Check and Index Tuning

## 1. Overview

This document provides a procedure for evaluating database search performance and identifying opportunities to improve query execution through PostgreSQL indexes.

The goal is to identify slow queries, examine their execution plans, apply appropriate indexes when necessary, and verify whether the changes improve database performance.

**Database:** PostgreSQL / Supabase

**Important:** The SQL examples are templates. Verify actual table names, column names, existing indexes, and query patterns before applying changes.

## 2. Objectives

- Evaluate database search performance.
- Identify queries that take longer than expected.
- Inspect query execution plans.
- Identify missing or inefficient indexes.
- Apply suitable index adjustments.
- Compare query performance before and after tuning.
- Maintain efficient database operations.

## 3. Performance Inspection

### 3.1 Identify Frequently Executed Queries

If `pg_stat_statements` is enabled and accessible, use it to inspect query performance.

```sql
SELECT
    query,
    calls,
    ROUND(total_exec_time::numeric, 2) AS total_time_ms,
    ROUND(mean_exec_time::numeric, 2) AS average_time_ms,
    ROUND(max_exec_time::numeric, 2) AS maximum_time_ms,
    rows
FROM pg_stat_statements
ORDER BY mean_exec_time DESC
LIMIT 20;
```

This report helps identify queries with high average execution times.

Note: Access to `pg_stat_statements` depends on database configuration and permissions. Query text may contain sensitive information and should be handled carefully.

### 3.2 Inspect Query Execution Plans

Use `EXPLAIN` to understand how PostgreSQL plans to execute a query.

```sql
EXPLAIN
SELECT *
FROM product
WHERE prodcode = 'SAMPLE-CODE';
```

For actual execution statistics:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM product
WHERE prodcode = 'SAMPLE-CODE';
```

Review the following information:

- Execution time.
- Sequential scans and index scans.
- Estimated versus actual rows.
- Shared buffer reads and hits.
- Join operations.
- Sorting and filtering operations.

**Warning:** `EXPLAIN ANALYZE` executes the query. Use caution with statements that modify data.

## 4. Existing Index Inspection

Before creating new indexes, inspect the indexes already available in the database.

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

This helps prevent duplicate or unnecessary indexes.

### Index Usage Inspection

```sql
SELECT
    relname AS table_name,
    indexrelname AS index_name,
    idx_scan AS index_scans,
    idx_tup_read AS tuples_read,
    idx_tup_fetch AS tuples_fetched
FROM pg_stat_user_indexes
ORDER BY idx_scan DESC;
```

Index usage statistics should be interpreted over an appropriate observation period. Low scan counts alone do not prove that an index is unnecessary.

## 5. Index Tuning Recommendations

Indexes should be based on actual query patterns.

Potential indexing opportunities include:

| Query Pattern | Possible Index |
|---|---|
| Search by product code | B-tree index on product code |
| Search by customer identifier | B-tree index on customer identifier |
| Filter sales by date | B-tree index on sale date |
| Search by employee identifier | B-tree index on employee identifier |
| Filter by status and date | Composite index based on filter order |

These are candidates for evaluation, not confirmed missing indexes.

### 5.1 Example: Product Code Index

```sql
CREATE INDEX IF NOT EXISTS idx_product_prodcode
ON public.product (prodcode);
```

### 5.2 Example: Sales Date Index

```sql
CREATE INDEX IF NOT EXISTS idx_sales_saledate
ON public.sales (sale_date);
```

### 5.3 Example: Composite Index

For queries that frequently filter by status and date:

```sql
CREATE INDEX IF NOT EXISTS idx_sales_status_date
ON public.sales (status, sale_date);
```

The column order should reflect actual filtering and sorting patterns.

**Important:** Confirm that these example tables and columns exist before running the statements.

## 6. Before-and-After Performance Comparison

Use the same representative query and similar database conditions when comparing performance.

Example:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM public.product
WHERE prodcode = 'SAMPLE-CODE';
```

Record the results:

| Metric | Before Tuning | After Tuning |
|---|---|---|
| Execution Time | To be measured | To be measured |
| Scan Type | To be measured | To be measured |
| Rows Processed | To be measured | To be measured |
| Buffer Activity | To be measured | To be measured |

Do not assume an index improves performance simply because it exists. Verify the execution plan and actual measurements.

## 7. Index Maintenance Considerations

Indexes improve some read operations but also introduce storage and maintenance costs.

Consider the following:

- Avoid creating duplicate indexes.
- Avoid indexing every column without a demonstrated need.
- Review indexes that are rarely used.
- Consider the effect of indexes on INSERT, UPDATE, and DELETE operations.
- Monitor database storage usage.
- Reassess index usefulness as query patterns change.

For large tables, consider `CREATE INDEX CONCURRENTLY` to reduce blocking of ordinary writes. It cannot run inside a transaction block, and migration tooling must support that execution mode.

## 8. Supabase Considerations

When working with Supabase:

- Apply schema changes through reviewed database migrations.
- Verify index definitions after migration.
- Consider Row Level Security policies when evaluating query plans and application behavior.
- Test using representative application queries and roles.
- Avoid exposing sensitive query information in logs.
- Monitor database resource usage after changes.

Do not modify production indexes without reviewing the migration and its operational impact.

## 9. Performance Verification Checklist

- [ ] Frequently executed queries have been identified.
- [ ] Slow queries have been reviewed.
- [ ] Existing indexes have been inspected.
- [ ] Query execution plans have been evaluated.
- [ ] Potential missing indexes have been identified.
- [ ] Duplicate or unnecessary indexes have been considered.
- [ ] Index changes have been reviewed before application.
- [ ] Before-and-after performance measurements have been recorded.
- [ ] Search results remain correct after tuning.
- [ ] Database write operations have been checked for regressions.
- [ ] Supabase permissions and application behavior have been verified.

## 10. Expected Outcome

The performance review should help identify inefficient database queries and determine whether appropriate index adjustments can improve search and retrieval speed.

All index changes should be supported by execution-plan analysis and measured performance improvements rather than assumptions.

## 11. Verification Notes

This document provides performance inspection procedures and illustrative SQL statements.

It does not confirm that the example indexes exist, that any changes have been applied to the live database, or that query performance has improved.

Actual schema details, query execution plans, index changes, and before-and-after measurements must be verified against the BYTESQUAD database.