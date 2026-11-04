# Team Database Setup

## 1. Purpose

This document explains how team members can prepare the database for the HOPE database migration.

## 2. Requirements

The migration scripts use PostgreSQL-style SQL. To run them, team members need:

- Access to the BYTESQUAD repository.
- A PostgreSQL database server.
- PostgreSQL command-line tool (`psql`).
- Approved database connection details.

## 3. Database Files

The `Database` folder contains the following migration files:

- `01_hope_base_tables.sql` — creates the HOPE database tables.
- `02_hope_data_migration.sql` — inserts the sample data into the tables.

## 4. Setup Procedure

1. Get the database connection details approved by the team.
2. Create or obtain access to the development database.
3. Run `01_hope_base_tables.sql` first.
4. Run `02_hope_data_migration.sql` second.
5. Verify that the tables and sample data were created successfully.

Use the migration runner script when it is available.

## 5. Team Guidelines

- Follow the database configuration agreed upon by the team.
- Never commit database passwords or other secrets to GitHub.
- Use a development database for testing.
- Coordinate with the team before changing shared database structures.

## 6. Troubleshooting

If a migration fails, check the error message, database connection, permissions, and execution order. Ask the team for help if the problem continues.