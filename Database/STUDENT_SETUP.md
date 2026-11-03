# Student Environment Setup

## 1. Purpose

This guide explains how students can prepare their environment to work with the HOPE database migration files.

## 2. Requirements

Students need the following tools and resources:

- Git to access the BYTESQUAD repository.
- Visual Studio Code or another text editor.
- PostgreSQL and the `psql` command-line tool to run the migration scripts.
- Approved database connection details from the team.

## 3. Setup Instructions

1. Clone or open the BYTESQUAD repository.
2. Open the `Database` folder.
3. Review `01_hope_base_tables.sql` and `02_hope_data_migration.sql`.
4. Obtain the PostgreSQL connection settings from the team.
5. Make sure PostgreSQL and `psql` are available before running the migration script.
6. Run `run_migrations.bat` from the `Database` folder when the database environment is ready.

## 4. Important Notes

- Do not share database passwords or commit them to GitHub.
- Use only the development database approved by the team.
- Run the base-table script before the sample-data script.
- Do not run migration scripts against a production database without authorization.

## 5. Troubleshooting

If `psql` is not recognized, check whether PostgreSQL is installed and whether its `bin` directory is included in the system PATH. Contact the team if you need help configuring the database connection.