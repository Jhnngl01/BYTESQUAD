# Database Seed Data and Default Roles

## Overview

This document describes the recommended approach for preparing database seed data and configuring default application roles for the ByteSquad system.

Seed data provides the initial records required for application setup, while default roles establish the foundation for role-based access control.

## 1. Objectives

- Prepare consistent initial database records.
- Establish default application roles.
- Maintain consistent permissions across environments.
- Prevent duplicate seed records.
- Ensure that sensitive credentials are not included in seed files.

## 2. Default Roles

The application may use the following roles, subject to confirmation against the existing authorization system.

| Role | Description |
|---|---|
| Administrator | Manages system configuration and user access |
| Manager | Handles permitted management operations |
| Staff | Performs assigned operational tasks |
| Employee | Accesses permitted employee features |

Role names and permissions must match the actual application implementation.

## 3. Seed Data Requirements

Seed data should:

- Use predictable and documented initial values.
- Follow existing database constraints.
- Avoid real customer or employee personal information.
- Avoid production passwords and secrets.
- Be safe to execute more than once where practical.
- Maintain valid relationships between seeded records.

## 4. Illustrative PostgreSQL Seed Script

The following example assumes a `roles` table with `name` and `description` columns.

```sql
INSERT INTO roles (name, description)
VALUES
    ('Administrator', 'System administration'),
    ('Manager', 'Management operations'),
    ('Staff', 'Operational staff access'),
    ('Employee', 'Employee application access')
ON CONFLICT (name) DO NOTHING;
```

The example requires a UNIQUE constraint on `roles.name`. Adjust the columns and role names to match the actual schema.

## 5. Default Role Assignment

New application users should receive only the appropriate default role.

Role assignment should happen through the application's trusted backend or approved database process.

Never allow users to grant themselves administrator privileges through an untrusted client request.

## 6. Permission Management

- Follow the principle of least privilege.
- Give each role only the permissions required for its responsibilities.
- Review permissions whenever roles are changed.
- Enforce permissions on the backend or database policy layer.
- Review Row Level Security (RLS) policies if Supabase is used.
- Avoid relying only on frontend visibility controls.

## 7. Seed Execution Workflow

1. Review the existing database schema.
2. Confirm existing roles and permissions.
3. Prepare the seed script.
4. Test it in a development database.
5. Verify that repeated execution does not create duplicates.
6. Confirm that role assignments work correctly.
7. Review database permissions.
8. Apply the approved seed process to the target environment.

## 8. Validation and Testing

| Test | Expected result |
|---|---|
| Run the seed script | Default roles are created |
| Run the seed script again | Duplicate roles are not created |
| Assign a valid role | Assignment succeeds |
| Assign a nonexistent role | Assignment is rejected |
| Employee accesses an administrator feature | Access is denied |
| Administrator accesses an authorized feature | Access is allowed |
| Unauthorized user attempts role modification | Request is rejected |

## 9. Completion Checklist

- [ ] Confirm the existing roles table.
- [ ] Confirm role names and permission mappings.
- [ ] Prepare the seed script.
- [ ] Add uniqueness protection for role names.
- [ ] Verify repeatable seed execution.
- [ ] Test default role assignment.
- [ ] Review backend authorization.
- [ ] Review database grants and RLS policies.
- [ ] Document the seed execution process.

## Notes

This document provides implementation guidance. SQL examples are illustrative and must be checked against the actual ByteSquad schema and authorization model before use. Do not overwrite existing roles or production permissions without reviewing their current configuration.