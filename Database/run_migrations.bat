
@echo off
setlocal

echo =====================================
echo       HOPE Database Migration
echo =====================================
echo.

if "%PGHOST%"=="" (
    echo ERROR: PGHOST is not set.
    echo Configure your PostgreSQL connection first.
    exit /b 1
)

if "%PGDATABASE%"=="" (
    echo ERROR: PGDATABASE is not set.
    exit /b 1
)

if "%PGUSER%"=="" (
    echo ERROR: PGUSER is not set.
    exit /b 1
)

where psql >nul 2>&1
if errorlevel 1 (
    echo ERROR: PostgreSQL psql was not found.
    echo Install PostgreSQL or add its bin folder to PATH.
    exit /b 1
)

echo Step 1: Creating HOPE base tables...
psql -v ON_ERROR_STOP=1 -f "%~dp0\01_hope_base_tables.sql"
if errorlevel 1 (
    echo ERROR: Base-table migration failed.
    exit /b 1
)

echo.
echo Step 2: Inserting HOPE sample data...
psql -v ON_ERROR_STOP=1 -f "%~dp0\02_hope_data_migration.sql"
if errorlevel 1 (
    echo ERROR: Sample-data migration failed.
    exit /b 1
)

echo.
echo HOPE database migration completed successfully.
endlocal
