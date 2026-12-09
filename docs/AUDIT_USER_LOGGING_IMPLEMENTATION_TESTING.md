# Audit User Logging Implementation and Testing

## Overview

This document describes the implementation requirements and testing procedures for recording user activities in the ByteSquad application.

Audit logging helps administrators monitor important user actions, investigate unexpected changes, and maintain accountability across the system.

## 1. Objectives

- Record important user activities.
- Identify the user responsible for each action.
- Record when an action occurred.
- Track relevant changes to application records.
- Support audit history review and investigation.
- Protect audit records from unauthorized modification.

## 2. Audit Log Information

An audit log record should contain the following information:

| Field | Description |
|---|---|
| id | Unique audit record identifier |
| user_id | User who performed the action |
| action | Activity performed |
| table_name | Database table affected |
| record_id | Identifier of the affected record |
| old_values | Previous record values, when applicable |
| new_values | Updated record values, when applicable |
| created_at | Date and time of the activity |

The actual field names and data types must follow the existing ByteSquad database schema.

## 3. Activities to Record

The application should consider recording important actions such as:

- User login and logout.
- Failed login attempts.
- User account creation.
- User account updates.
- User account deletion.
- Role and permission changes.
- Product creation and updates.
- Sales transactions.
- Payment recording and updates.
- Important administrative operations.

Avoid recording unnecessary personal information, passwords, authentication tokens, or other sensitive secrets.

## 4. Illustrative PostgreSQL Table

The following SQL is an example only. Confirm the actual user table, primary key, and migration conventions before implementation.

```sql
CREATE TABLE audit_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT,
    action TEXT NOT NULL,
    table_name TEXT,
    record_id TEXT,
    old_values JSONB,
    new_values JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

The `user_id` relationship should be configured according to the actual authentication architecture. If audit records must remain available after an account is deleted, consider the appropriate foreign-key behavior before adding a constraint.

## 5. Logging Implementation Requirements

Audit events should be recorded through trusted backend or database operations.

Recommended practices:

- Obtain the actor's identity from a trusted authenticated session.
- Do not trust a user ID supplied directly by the frontend.
- Record important changes consistently.
- Use database transactions when an audit record must correspond to a successful data change.
- Record failed authentication attempts through a secure authentication logging mechanism.
- Restrict modification and deletion of audit records.
- Avoid exposing audit information to unauthorized users.

## 6. Audit Log Query Example

Illustrative query for retrieving recent audit activity:

```sql
SELECT
    id,
    user_id,
    action,
    table_name,
    record_id,
    created_at
FROM audit_logs
ORDER BY created_at DESC
LIMIT 100;
```

An administrator-facing audit history should support appropriate filters, such as:

- User
- Action type
- Affected table
- Record identifier
- Date range

All queries must enforce the application's authorization rules.

## 7. Security Considerations

- Restrict audit log access to authorized roles.
- Prevent ordinary users from editing or deleting audit records.
- Never store passwords, reset tokens, or access tokens in audit fields.
- Avoid exposing sensitive old and new values.
- Apply appropriate Row Level Security (RLS) policies if Supabase is used.
- Protect audit records from unauthorized database access.
- Define an appropriate retention policy.

## 8. Testing Requirements

| Test | Expected result |
|---|---|
| User performs a supported action | Audit record is created |
| User updates a record | Relevant old and new values are recorded |
| User performs an unauthorized action | Operation is rejected and security logging follows the application's policy |
| User attempts to view restricted audit records | Access is denied |
| Ordinary user attempts to modify audit records | Access is denied |
| Audit query uses a date filter | Only matching records are returned |
| Audit query uses a user filter | Only that user's authorized records are returned |
| Sensitive information is processed | Secrets are not written into audit logs |
| Application data transaction fails | No misleading success audit record is committed |

## 9. Verification Checklist

- [ ] Confirm the existing audit logging architecture.
- [ ] Identify important application events to record.
- [ ] Confirm the audit log table structure.
- [ ] Implement trusted user identification.
- [ ] Record successful important actions.
- [ ] Record relevant changes to application records.
- [ ] Restrict audit log access.
- [ ] Review RLS policies and database permissions.
- [ ] Test audit creation and retrieval.
- [ ] Test unauthorized access attempts.
- [ ] Verify sensitive information is excluded.
- [ ] Document audit retention and maintenance procedures.

## Notes

This document provides implementation and testing guidance. The SQL example is illustrative and has not been verified against the actual ByteSquad database schema.

Confirm the existing audit logging implementation before adding another audit table or duplicating existing logging functionality. Test changes in a development or staging environment before production deployment.