# Sprint 1 Test Plan & Acceptance Criteria

## 1. Scope
- Module: Authentication & User Management
- Target Roles: Superadmin, Admin, User

## 2. Test Cases

### TC-01: User Registration
- Expected Outcome: New user account created in pending status with User role.

### TC-02: User Login
- Expected Outcome: Successful login redirects to Dashboard with correct role badge.

### TC-03: Access Control
- Expected Outcome: User Management screen is hidden from standard users.

### TC-04: Password Reset
- Expected Outcome: User triggers password reset and receives confirmation link or prompt.

### TC-05: Supabase Auth & Database Sync
- Expected Outcome: Created user record correctly maps to Supabase database.

## 3. Test Execution Results

| Test Case | Expected Outcome | Actual Result | Status |
| :--- | :--- | :--- | :--- |
| **TC-01: Form Validation** | Triggers error on empty fields or password under 12 characters. | HTML5 & frontend validation showed correct error messages. | **PASSED** |<img width="1276" height="882" alt="image" src="https://github.com/user-attachments/assets/0202b000-7deb-45e8-932a-88c06b16cd87" /> <img width="1362" height="876" alt="image" src="https://github.com/user-attachments/assets/39616a79-ffdc-458a-9b08-f0fa1c8dda16" />
| **TC-01: Account Submission** | Creates pending account in database. | Submission blocked due to missing local Supabase environment variables. | **FAILED / BLOCKED** | <img width="1891" height="887" alt="image" src="https://github.com/user-attachments/assets/2250c6f1-d351-4aa7-aff6-1d00f2f5ebfb" />

