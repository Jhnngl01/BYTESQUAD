# Hope, Inc. ERP — QA Test Plan & Execution Log

## 1. Bug Reports and Fix Verification

**Test Suite Execution:**
* `Dashboard/auth.test.js`: 9 passed, 0 failed
* `supabase/functions/manage-erp-users/authorization.test.js`: 9 passed, 0 failed
* `supabase/functions/manage-erp-users/profile.test.js`: 4 passed, 0 failed
* **Total:** 22 passed, 0 failed
* **Link Scan:** No broken local HTML references or fragments detected.

| Bug ID | Module / File | Severity | Steps to Reproduce | Actual Behavior | Expected Behavior | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | `Login/index.html`, `login.js` | Low | Open Register, fill in the required name and email fields, then select **Request an account**. | No request is sent and the entered details are discarded. The page says registration is unavailable, despite presenting this as an account request. | Make the request flow functional, or clearly present registration as unavailable without collecting details or labeling the action as a request. | Open |
| **BUG-02** | `login.js` | Medium | Complete a valid password reset; make the subsequent local sign-out fail or time out. | The password update may have succeeded, but the shared catch reports that the password could not be updated and suggests the reset link expired. | Report password-update success separately from sign-out failure so the user is not told the password change failed when it succeeded. | Open |
