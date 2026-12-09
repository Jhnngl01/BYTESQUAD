# Password Reset Token Database Migration

## Overview

This document describes the database structure and migration requirements for securely managing password reset tokens in the ByteSquad application.

The password reset process should allow users to request a password reset without exposing their accounts to unauthorized access.

The database must support secure token storage, expiration, one-time use, and reliable association with the correct user account.

> **Important:** The SQL examples are illustrative PostgreSQL templates. Confirm the actual ByteSquad schema, user table, primary key, migration framework, and existing authentication implementation before applying them.

## 1. Migration Objectives

The migration should:

- Store password reset token information securely.
- Associate each reset token with an existing user account.
- Track token expiration.
- Prevent expired or previously used tokens from being accepted.
- Prevent duplicate token digests.
- Support efficient token lookup.
- Protect sensitive authentication information.

## 2. Suggested Database Structure

A password reset token record may contain the following fields:

| Column | Purpose |
|---|---|
| id | Unique identifier for the reset request |
| user_id | Reference to the application user |
| token_hash | Secure digest of the generated reset token |
| expires_at | Date and time when the token expires |
| used_at | Date and time when the token was successfully used |
| created_at | Date and time when the reset request was created |

The actual column names and data types should follow the project's existing database conventions.

## 3. Illustrative PostgreSQL Migration

The following example assumes an existing `app_user` table with an `id` primary key.

```sql
CREATE TABLE password_reset_tokens (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_password_reset_user
        FOREIGN KEY (user_id)
        REFERENCES app_user(id)
        ON DELETE CASCADE
);
```

**Schema adjustment required:** If the existing user table uses a different primary key or data type, update the foreign key and `user_id` column accordingly.

The `ON DELETE CASCADE` behavior should also be reviewed against the application's account-retention requirements.

## 4. Token Security Requirements

Password reset tokens must be unpredictable and difficult to guess.

Recommended practices:

- Generate tokens using a cryptographically secure random generator.
- Use sufficient random entropy.
- Store only a secure digest of the token, never the original plaintext token.
- Send the original token to the user through the approved password reset channel.
- Compare the submitted token by hashing it and looking up the digest.
- Never log plaintext tokens or include them in error messages.
- Do not expose whether an email address or account exists during reset requests.

The token should be invalidated after successful password reset.

## 5. Expiration and One-Time Use

A reset token should only be accepted when:

- Its digest matches an existing record.
- Its expiration time has not passed.
- Its `used_at` value is NULL.
- Its associated user account is eligible for password reset.

Illustrative validation query:

```sql
SELECT id, user_id
FROM password_reset_tokens
WHERE token_hash = $1
  AND expires_at > NOW()
  AND used_at IS NULL;
```

The application must perform validation and consumption safely to prevent the same token from being used multiple times.

## 6. Indexing

The unique constraint on `token_hash` already creates a unique index.

An additional index can help retrieve reset requests by user:

```sql
CREATE INDEX idx_password_reset_tokens_user_id
ON password_reset_tokens(user_id);
```

An index for expiration cleanup may also be useful:

```sql
CREATE INDEX idx_password_reset_tokens_expires_at
ON password_reset_tokens(expires_at);
```

Review existing indexes before creating duplicates.

## 7. Atomic Password Reset Process

The password reset operation should be handled as a controlled transaction or equivalent atomic application workflow.

Recommended sequence:

1. Receive the submitted reset token and new password.
2. Hash the submitted token using the same digest procedure used during token creation.
3. Locate the matching token record.
4. Verify that the token is unused and unexpired.
5. Validate the new password against application password rules.
6. Update the user's password using the application's approved password-hashing algorithm.
7. Mark the reset token as used.
8. Commit the operation.
9. Notify the user that the password was successfully changed.

If any required operation fails, the password change and token consumption must not leave the database in an inconsistent state.

Use row locking or another concurrency-safe mechanism so simultaneous requests cannot successfully consume the same token.

## 8. Expired Token Cleanup

Expired and used reset records should not remain indefinitely.

An illustrative cleanup query is:

```sql
DELETE FROM password_reset_tokens
WHERE expires_at < NOW()
   OR used_at IS NOT NULL;
```

Run cleanup through an approved scheduled job or maintenance process. Confirm retention and audit requirements before deleting records.

## 9. Validation and Testing

| Test | Expected result |
|---|---|
| Create a reset request for an existing user | Token record is created |
| Store a token | Only its digest is stored |
| Submit a valid token | Token is accepted |
| Submit an invalid token | Request is rejected |
| Submit an expired token | Request is rejected |
| Reuse a consumed token | Request is rejected |
| Submit simultaneous reset requests using one token | Only one request succeeds |
| Delete an associated user | Behavior follows the approved foreign-key policy |
| Complete a password reset | Password is updated and token is consumed |

Also verify that reset tokens do not appear in application logs, database exports intended for ordinary users, or error responses.

## 10. Permissions and Access Control

- Restrict access to the password reset token table.
- Allow only the required backend operations.
- Do not expose token records through ordinary user-facing queries.
- Review Row Level Security (RLS) policies if the application uses Supabase.
- Never allow users to read another user's reset token records.
- Keep database credentials and authentication secrets out of source control.

## 11. Completion Checklist

- [ ] Confirm the existing user table and primary key.
- [ ] Review the existing authentication and password reset implementation.
- [ ] Create the migration using the repository's established framework.
- [ ] Add the password reset token table.
- [ ] Add the user foreign key.
- [ ] Add the unique token digest constraint.
- [ ] Add appropriate indexes.
- [ ] Implement secure token generation and digest storage.
- [ ] Implement expiration and one-time-use validation.
- [ ] Ensure password updates and token consumption are atomic.
- [ ] Review database permissions and RLS policies.
- [ ] Test valid, invalid, expired, and reused tokens.
- [ ] Verify cleanup and logging behavior.

## Notes

This document is an implementation guide and does not confirm that the migration has been applied.

All SQL examples must be checked against the actual ByteSquad database schema and migration conventions. Test changes in a development or staging environment before applying them to production.