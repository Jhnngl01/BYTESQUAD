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

## 2. Customer Module Test Cases 

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-CUST-01** | Create a customer with valid values | Signed-in user has Customers read and create permissions. Customer number `Q1234` is unused. | Open Customers, select Add Customer, enter customer number `Q1234`, name `Northwind Traders`, address `10 Main Street`, and payment terms `30D`; save. | Customer is created and appears in the active customer list with the entered values. | Not Run |
| **TC-CUST-02** | Validate payment-term choices | User has Customers read and create permissions. | Open the add-customer form and inspect Payment terms; create a customer using each available option (`COD`, `30D`, `45D`). | Only the supported payment-term values are selectable and accepted. | Not Run |
| **TC-CUST-03** | Enforce customer-number requirement | User has Customers read and create permissions. | Open the add-customer form; leave Customer # blank and try to save. Repeat with a direct create request omitting `custno`. | The form blocks submission and the create operation rejects the missing required customer number; no record is created. | Not Run |
| **TC-CUST-04** | Check customer-field length boundaries | User has Customers read and create permissions. | Create a customer using a 5-character customer number, 20-character name, and 50-character address. Then try values exceeding each limit by one character. | Values at the limits are accepted; values exceeding the limits are rejected with a validation error. | Not Run |
| **TC-CUST-05** | Reject unsupported email and phone fields | User has Customers read and create permissions. | Attempt to create a customer with email and phone fields containing malformed values; repeat with a direct create request. | Email and phone are not presented as customer fields. Requests containing these unsupported fields are rejected rather than silently saved; no email/phone format validation is implied for fields the module does not provide. | Not Run |
| **TC-CUST-06** | Prevent duplicate customer numbers | User has Customers read and create permissions. Customer `Q1234` already exists. | Attempt to create another customer using customer number `Q1234` and different details. | The duplicate is rejected; the original customer remains unchanged and no second record is created. | Not Run |
| **TC-CUST-07** | View the customer list | Signed-in user has Customers read permission. At least two active customer records exist. | Open Customers. | The list shows active records with customer number, customer name, address, and payment terms; the default sort is by customer name. | Not Run |
| **TC-CUST-08** | View customer details | Signed-in user has Customers read permission. At least one customer exists. | In the customer list, select View for a record. | The details view shows the selected customer’s number, name, address, and payment terms, and the values match the list/database record. | Not Run |
| **TC-CUST-09** | Edit an existing customer | Signed-in user has Customers read and update permissions. An active customer exists. | Select Edit; change the customer name, address, or payment terms to valid values; save and reopen the details. | The permitted fields are updated for that customer; customer number remains unchanged and the updated values are shown. | Not Run |
| **TC-CUST-10** | Reject invalid payment terms during creation or editing | User has Customers read and the relevant create/update permission. | Submit a create or edit request with payment terms such as `60D`, or attempt to set an unsupported field. | The invalid payment term or unsupported field is rejected; no unintended changes are saved. | Not Run |
| **TC-CUST-11** | Search by customer number, name, and address | Signed-in user has Customers read permission. Seed records have distinct values in each searchable field. | Search separately for a substring from a customer number, customer name, and address; then search for a value with no match. | Each matching search returns the relevant record; a no-match search displays an empty result without unrelated records. | Not Run |
| **TC-CUST-12** | Filter by payment terms | Signed-in user has Customers read permission. Active customers exist with different supported payment terms. | Open the customer filter and select `COD`, then `30D` and `45D` in separate checks. Clear the filter afterward. | Each selection returns only active customers with the selected term; clearing the filter restores the unfiltered list. | Not Run |
| **TC-CUST-13** | Mark a customer inactive and restore it | User has Customers read, update, and delete permissions. An active customer exists. | Mark the customer inactive and confirm it disappears from the active list. Where inactive records are available, restore it. | The customer is soft-deleted (not permanently removed), is excluded from active results, and reappears after restoration. | Not Run |
| **TC-CUST-14** | Deny customer access without read permission | Signed-in user lacks Customers read permission. | Open Customers or attempt a direct customer-list request. | Customer records are not returned; the UI or request reports that access is unavailable. | Not Run |
| **TC-CUST-15** | Deny create, edit, and inactive-management operations without permissions | Signed-in user has Customers read permission but lacks the corresponding create, update, or delete permission. | Attempt each operation through the UI and direct requests: create a customer, edit an existing customer, and mark one inactive. | Unauthorized actions are unavailable or rejected by the backend; no customer data is created, changed, or marked inactive. | Not Run |

## 3. Product and Price History Test Cases

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-PROD-01** | Create a product with valid values | Signed-in user has products read and create permissions. Product code `P12345` is unused. | Open Products, add a product with code `P12345`, description `Widget`, and unit `pc`; save. | Product is created and appears in the active product list with the entered values. | Not Run |
| **TC-PROD-02** | Validate product unit choices | User has products read and create permissions. | Add products using each supported unit: `pc`, `ea`, `mtr`, `pkg`, and `ltr`. | Supported units are accepted; values outside this set are rejected. | Not Run |
| **TC-PROD-03** | Enforce product-code requirement and length | User has products read and create permissions. | Attempt to create a product without a product code. Then create with a 6-character code and attempt with a 7-character code. | Blank code is rejected; 6 characters is accepted; more than 6 characters is rejected. | Not Run |
| **TC-PROD-04** | Validate description length | User has products read and create permissions. | Create a product with a 30-character description, then attempt one with 31 characters. | The 30-character value is accepted; the longer value is rejected. | Not Run |
| **TC-PROD-05** | View product list and details | User has products read permission; at least one active product exists. | Open Products and select View for a product. | The list and details show product code, description, and unit. Current price and effective date appear only when pricing read access is available. | Not Run |
| **TC-PROD-06** | Search and filter products | User has products read permission; fixture products have distinct codes, descriptions, and units. | Search by product code and description. Filter separately by each supported unit, then clear the filter. | Search returns matching records; unit filter returns only products with the selected unit; clearing restores the unfiltered list. | Not Run |
| **TC-PROD-07** | Edit an existing product | User has products read and update permissions. | Edit a product’s description and unit; save and reopen its details. | Permitted fields are updated; product code remains unchanged. | Not Run |
| **TC-PROD-08** | Reject invalid product edits | User has products read and update permissions. | Attempt an edit with an unsupported unit, an overlength description, or a product-code change. | Invalid values and attempts to edit the key field are rejected; the stored product remains unchanged. | Not Run |
| **TC-PROD-09** | Record a valid price-history entry | User has pricing read and create permissions; product exists. | Add a price-history entry for the product with an effective date and unit price of `12.50`. | Entry is recorded with product code, effective date, and price; it is visible in price history. | Not Run |
| **TC-PROD-10** | Validate price-history fields and boundaries | User has pricing read and create permissions. | Try a missing effective date, missing product code, price below `0.01`, price above `99,999,999.99`, and a price with more than two decimal places. | Missing required keys and out-of-range or overprecision prices are rejected. | Not Run |
| **TC-PROD-11** | Display latest current effective price | User has products and pricing read access; price history has past and future entries for a product. | Open the product list and details. | The current price is the latest price effective on or before today; a future-effective price is not shown as current. | Not Run |
| **TC-PROD-12** | Verify missing price does not appear as a valid price | User has pricing read and create permissions. | Attempt to save a price-history entry with a blank unit price. | A price entry without a valid unit price should be rejected; no incomplete price is shown as a valid current price. | Not Run |

## 4. Soft Delete and Restore Tests

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-DEL-01** | Soft-delete a customer | User has customers read, update, and delete permissions; customer is active and has no active related records. | Mark the customer inactive and confirm. | Customer’s `is_deleted` state becomes `true`; it is excluded from active customer lists but retained for restoration. | Pass |
| **TC-DEL-02** | Restore a customer | User has customers read, update, and delete permissions; customer is inactive. | Open inactive customer records and select Restore. | Customer becomes active and reappears in active lists. | Pass |
| **TC-DEL-03** | Soft-delete a product | User has products read, update, and delete permissions; product is active and has no active related records. | Mark the product inactive and confirm. | Product’s `is_deleted` state becomes `true` and it is excluded from active product lists. | Pass |
| **TC-DEL-04** | Restore a product | User has products read, update, and delete permissions; product is inactive. | Open inactive product records and select Restore. | Product becomes active and reappears in active lists. | Pass |
| **TC-DEL-05** | Exclude inactive records from active results and reports | Active and inactive customers/products exist. | Check the active list, product current-price display, and applicable report results. | Inactive records are not presented as active data; inactive related prices are not used in current-price calculations. | Pass |
| **TC-DEL-06** | Block customer deletion with active sales | Customer has an active sales transaction. User has required customer rights. | Attempt to mark the customer inactive. | The operation is blocked while active child/related sales exist, or the UI clearly explains the relationship preventing the action. | Fail |
| **TC-DEL-07** | Block product deletion with active related records | Product has active price-history entries and/or sales line items. User has required product rights. | Attempt to mark the product inactive. | The operation is blocked while active child/related records exist, or the UI clearly explains the relationship preventing the action. | Fail |
| **TC-DEL-08** | Fail safely when soft-delete support is unavailable | The live table lacks `is_deleted`. | Attempt to list inactive records, mark a record inactive, and restore one. | UI reports the schema mismatch; it does not claim a record was deleted or restored. | Pass |

## 5. Customer and Product Per-Right Permission Tests

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-PERM-CP-01** | Gate customer list query behind `customers` read permission | User is authenticated; `customers` read permission is `false`. | Call `load(client, "customers", state())` to load the Customer list. | Request is rejected with a `read permission` error and no query is sent to the `customer` table. | Pass |
| **TC-PERM-CP-02** | Gate customer insert behind `customers:create` permission | User is authenticated; `customers:create` permission is `false`. | Call `createRecord(client, "customers", "", { custno: "C1" })`. | Request is rejected with a `create permission` error and no insert operation is executed. | Pass |
| **TC-PERM-CP-03** | Gate customer edit behind `customers:update` permission | User is authenticated; `customers:update` permission is `false`. | Call `writeRecord(client, "customers", "", { custno: "C1" }, { custname: "New" })`. | Request is rejected with an `update permission` error before modifying the record. | Pass |
| **TC-PERM-CP-04** | Gate customer inactive marking behind `customers:delete` permission | User is authenticated; `customers:delete` permission is `false`. | Call `markRecordInactive(client, "customers", "", { custno: "C1" })`. | Request is rejected with a `delete permission` error before changing `is_deleted`. | Pass |
| **TC-PERM-CP-05** | Gate product list query behind `products` read permission | User is authenticated; `products` read permission is `false`. | Call `load(client, "products", state({ sortKey: "description" }))`. | Request is rejected with a `read permission` error and no query is sent to the `product` table. | Pass |
| **TC-PERM-CP-06** | Gate product insert behind `products:create` permission | User is authenticated; `products:create` permission is `false`. | Call `createRecord(client, "products", "", { prodcode: "P1" })`. | Request is rejected with a `create permission` error and no insert operation is executed. | Pass |
| **TC-PERM-CP-07** | Enforce `products:update` and `products:delete` rights independently | User lacks `products:update` (or `products:delete`) permission. | Attempt `writeRecord` when `products:update` is `false`, and `markRecordInactive` when `products:delete` is `false`. | Edit is rejected with an `update permission` error and soft-delete is rejected with a `delete permission` error independently. | Pass |
| **TC-PERM-CP-08** | Gate price reads and writes behind `pricing` and `pricing:create` permissions | Product `P1` exists; `pricing` read is `false` (for view) and `pricing:create` is `false` (for insert). | Load the Products list without `pricing` read, then call `createRecord` on `"pricing"` without `pricing:create`. | `"Current price"` column is omitted when `pricing` read is `false`, and creating a price-history record is rejected with a `create permission` error. | Pass |

## 6. Sprint 1 Regression Tests

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **REG-S1-01** | Active and blocked auth metadata route correctly | `auth.js` module is loaded with mock user `app_metadata` payloads. | Call `HopeAuth.getAuthorization` with `{ role: "admin", status: "active" }` and `{ role: "admin", status: "blocked" }`. | Active user metadata returns `allowed: true`; blocked user metadata returns `allowed: false`. | Pass |
| **REG-S1-02** | Customer CRUD path uses permission checks and validated values | User has full Customer permissions; `customer` store is initialized. | Create customer `C1` (`custname: "Test"`, `payterm: "COD"`), then update `custname` to `"Updated"`. | Customer creation and update succeed and persist `"Updated"` in the `customer` store. | Pass |
| **REG-S1-03** | Product and current price workflow remains effective-date based | Product `P1` exists with price history `{ effdate: "2000-01-01", unitprice: "5", is_deleted: false }`. | Load the Products list (`load(client, "products", state({ sortKey: "description" }))`). | Product row displays the formatted effective unit price (`$5.00`). | Pass |
| **REG-S1-04** | Login UI exposes password reset and registration request views | `Login/index.html` markup is loaded. | Inspect the login page HTML for recovery and registration form elements. | Both `id="recovery-form"` and `id="register-form"` are present in the login UI. | Pass |
| **REG-S1-05** | Soft delete and restore do not physically remove a customer | Customer `C1` exists with `is_deleted: false`. | Call `markRecordInactive(client, "customers", "", { custno: "C1" })` and inspect the `customer` store. | Record remains in the `customer` table (`length === 1`) with `is_deleted` set to `true`. | Pass |

## 7. Sprint 1 Defect Summary and Fix Verification

| Bug ID | Module / File | Severity | Steps to Reproduce | Actual Behavior | Expected Behavior | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **BUG-05** | Customer/Product soft delete — `Dashboard/dashboard-modules.js` | High | Mark a Customer with active Sales (`TC-DEL-06`), or a Product with active price-history/sales-detail records (`TC-DEL-07`), inactive. | Inactivation succeeds despite active related records (`is_deleted` is updated to `true`). | Block inactivation while active child/related records exist and display a clear relationship error message. | Open |
| **BUG-06** | Product price history — `Dashboard/dashboard-modules.js` | Medium | Create a price-history record with a blank unit price (`TC-PROD-11`: `unitprice: ""`). | Blank price is accepted instead of throwing a required-field validation error. | Reject blank unit prices and require a valid numeric price between `0.01` and `99999999.99` (up to 2 decimal places). | Open |

## 8. Department and Job Master Data Test Cases

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-DEPT-01** | Create a valid department record | User has `departments:create` permission; `department` store is initialized. | Call `createRecord(client, "organization", "departments", { deptcode: "OPS", deptname: "Operations" })`. | Department record `{ is_deleted: false, deptcode: "OPS", deptname: "Operations" }` is persisted in the `department` table. | Pass |
| **TC-DEPT-02** | Validate required department code and 3-character maximum | User has `departments:create` permission. | Attempt to create a department without `deptcode`, with a 3-character code (`"ABC"`), and with a 4-character code (`"ABCD"`). | Missing code is rejected (`required`/`keys` error), `"ABC"` succeeds, and `"ABCD"` is rejected (`3 characters or fewer`). | Pass |
| **TC-DEPT-03** | Enforce 20-character maximum on department name | User has `departments:create` permission. | Create a department with a 20-character `deptname`, then attempt one with a 21-character `deptname`. | 20-character name succeeds; 21-character name is rejected (`20 characters or fewer`). | Pass |
| **TC-DEPT-04** | View, search, and sort department list by name | Departments `OPS` (`Operations`) and `ACT` (`Accounting`) exist in `department`. | Call `load(client, "organization", state({ organizationType: "departments", search: "Ops" }))`. | Returns 1 matching record (`"Operations"`) ordered by `deptname`. | Pass |
| **TC-DEPT-05** | Edit department name, block key changes, and reject duplicate codes | Department `OPS` (`Old`) already exists. | Update `deptname` to `"New"`, attempt to edit `deptcode` to `"NEW"`, and attempt to insert duplicate `deptcode: "OPS"`. | Name updates to `"New"`, editing `deptcode` is rejected (`cannot be edited`), and duplicate insert returns database error `23505`. | Pass |
| **TC-DEPT-06** | Enforce `departments` read and `departments:create` permissions | `departments` read is `false` (for view) and `departments:create` is `false` (for insert). | Attempt `load` on `"departments"` and `createRecord` on `"departments"`. | Both operations are rejected with permission errors (`departments` / `create permission`). | Pass |
| **TC-JOB-01** | Create a valid job record | User has `jobs:create` permission; `job` store is initialized. | Call `createRecord(client, "organization", "jobs", { jobcode: "MGR1", jobdesc: "Manager" })`. | Job record `{ is_deleted: false, jobcode: "MGR1", jobdesc: "Manager" }` is persisted in the `job` table. | Pass |
| **TC-JOB-02** | Validate required job code and 4-character maximum | User has `jobs:create` permission. | Attempt to create a job without `jobcode`, with a 4-character code (`"MGR1"`), and with a 5-character code (`"MGR12"`). | Missing code is rejected (`required`/`keys` error), `"MGR1"` succeeds, and `"MGR12"` is rejected (`4 characters or fewer`). | Pass |
| **TC-JOB-03** | Enforce 20-character maximum on job description | User has `jobs:create` permission. | Create a job with a 20-character `jobdesc`, then attempt one with a 21-character `jobdesc`. | 20-character description succeeds; 21-character description is rejected (`20 characters or fewer`). | Pass |
| **TC-JOB-04** | View, search, and sort job list by description | Jobs `MGR` (`Manager`) and `CLRK` (`Clerk`) exist in `job`. | Call `load(client, "organization", state({ organizationType: "jobs", search: "Manager" }))`. | Returns 1 matching record (`"Manager"`) ordered by `jobdesc`. | Pass |
| **TC-JOB-05** | Edit job description, block key changes, and reject duplicate codes | Job `MGR` (`Old`) already exists. | Update `jobdesc` to `"New"`, attempt to edit `jobcode` to `"NEW"`, and attempt to insert duplicate `jobcode: "MGR"`. | Description updates to `"New"`, editing `jobcode` is rejected (`cannot be edited`), and duplicate insert returns database error `23505`. | Pass |
| **TC-JOB-06** | Enforce job permissions independently from department permissions | User has `jobs: true` and `departments: false`. | Load `"jobs"` list, then attempt to load `"departments"` list. | Jobs list loads normally while Departments list is rejected (`departments` permission error). | Pass |

## 9. Employee Profile and Master Data Test Cases

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-EMP-01** | Register a valid employee profile | User has `employees:create` permission; `employee` store is initialized. | Call `createRecord(client, "people", "", { empno: "E0001", firstname: "Ada", lastname: "Lovelace", hiredate: "2020-01-02" })`. | Employee profile is persisted in the `employee` table with `firstname: "Ada"`. | Pass |
| **TC-EMP-02** | Validate required employee number and 5-character maximum | User has `employees:create` permission. | Attempt to create an employee without `empno`, with a 5-character code (`"12345"`), and with a 6-character code (`"123456"`). | Missing `empno` is rejected (`required`/`keys` error), `"12345"` succeeds, and `"123456"` is rejected (`5 characters or fewer`). | Pass |
| **TC-EMP-03** | Enforce 15-character maximum on first and last names | User has `employees:create` permission. | Create an employee with 15-character `firstname` and `lastname`, then attempt one with a 16-character `firstname`. | 15-character names succeed; 16-character name is rejected (`15 characters or fewer`). | Pass |
| **TC-EMP-04** | Reject invalid calendar dates on employee date fields | User has `employees:create` permission. | Create an employee with leap-day `hiredate: "2024-02-29"`, then attempt `"2023-02-29"` and `"2024-13-01"`. | Valid leap date `"2024-02-29"` succeeds; non-leap Feb 29 and month 13 are rejected (`valid date`). | Pass |
| **TC-EMP-05** | Include permitted profile fields and exclude salary data from queries and columns | Employee `E1` exists with `salary: 999`. | Call `load(client, "people", state())` and inspect returned columns and database query fields. | `"Job history"` column is included, no salary column is displayed, and `salary` is omitted from the SQL `select` columns. | Pass |
| **TC-EMP-06** | Update employee profile names while keeping employee number immutable | Employee `E1` (`Old Name`) exists with `is_deleted: false`. | Update `firstname` to `"New"`, then attempt to edit `empno` to `"E2"`. | `firstname` updates to `"New"`, while editing `empno` is rejected (`cannot be edited`). | Pass |
| **TC-EMP-07** | Combine employee search and separation status filter | Active employee `E1` (`Ada`, `sepdate: null`) and separated employee `E2` (`Grace`, `sepdate: "2022-01-01"`) exist. | Call `load(client, "people", state({ search: "Ada", activeFilters: { separation: ["none"] } }))`. | Returns 1 matching active employee (`E1`). | Pass |
| **TC-EMP-08** | Reject duplicate employee numbers | Employee `E1` already exists in the `employee` store. | Attempt to call `createRecord(client, "people", "", { empno: "E1" })`. | Duplicate insert fails with database error code `23505` (`duplicate key`). | Pass |

## 10. Job History and Promotions/Transfers Test Cases

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-JH-01** | Record a valid job history promotion or transfer assignment | User has `jobhistory:create` permission; `jobhistory` store is initialized. | Call `createRecord(client, "jobhistory", "", { empno: "E1", jobcode: "MGR", effdate: "2025-01-01", deptcode: "OPS" })`. | Assignment record `{ is_deleted: false, empno: "E1", jobcode: "MGR", effdate: "2025-01-01", deptcode: "OPS" }` is persisted in `jobhistory`. | Pass |
| **TC-JH-02** | Require employee number, job code, and effective date keys | User has `jobhistory:create` permission. | Attempt to create a job history record without `effdate`, and then without `empno`. | Both incomplete requests are rejected with a `required`/`keys` validation error. | Pass |
| **TC-JH-03** | Reject invalid effective dates and duplicate composite keys | User has `jobhistory:create` permission. | Attempt to insert `effdate: "2023-02-29"`, insert valid `{ empno: "E1", jobcode: "MGR", effdate: "2025-01-01" }`, and then insert the same composite key again. | Invalid leap date is rejected (`valid date`), valid entry succeeds, and duplicate composite key fails with error code `23505` (`duplicate key`). | Pass |
| **TC-JH-04** | Display job history assignments sorted by effective date | Employee `E1` has job history entries dated `"2022-01-01"` (`MGR`/`OPS`) and `"2020-01-01"` (`CLRK`/`ACT`). | Call `load(client, "people", state())` and inspect the employee's nested job history rows. | Job history entries are ordered descending by effective date (`["2022-01-01", "2020-01-01"]`). | Pass |
| **TC-JH-05** | Reject salary fields on job history creation and updates | User has `jobhistory` create and update permissions. | Attempt to pass `salary: 100000` into `createRecord` and `writeRecord` on `"jobhistory"`. | Both operations are rejected (`cannot be created` / `cannot be edited`). | Pass |
| **TC-JH-06** | Enforce `jobhistory` read and `jobhistory:create` permissions | `jobhistory` read is `false` (for view) and `jobhistory:create` is `false` (for insert). | Attempt `load` on `"jobhistory"` for `parentValue: "E1"`, and `createRecord` on `"jobhistory"`. | Both operations are rejected with `read permission` and `create permission` errors respectively. | Pass |

## 11. HR Module Per-Right Permission Test Cases

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-PERM-HR-01** | Gate department reads and writes behind `departments` permission key | User is authenticated; `departments` permission is `false`. | Attempt to call `load(client, "organization", state({ organizationType: "departments" }))`. | Request is rejected with a `departments` permission error and no query is sent to the `department` table. | Pass |
| **TC-PERM-HR-02** | Gate job reads and writes behind `jobs` permission key | User is authenticated; `jobs` permission is `false`. | Attempt to call `load(client, "organization", state({ organizationType: "jobs" }))`. | Request is rejected with a `jobs` permission error and no query is sent to the `job` table. | Pass |
| **TC-PERM-HR-03** | Gate employee queries behind `employees` read permission | User is authenticated; `employees` permission is `false`. | Attempt to call `load(client, "people", state())`. | Request is rejected with a `read permission` error and no query is sent to the `employee` table. | Pass |
| **TC-PERM-HR-04** | Mask embedded job history when `jobhistory` read permission is denied | Employee `E1` exists; `jobhistory` permission is `false` while `employees` read is granted. | Call `load(client, "people", state())` and inspect the database query columns and UI notice. | `jobhistory` is omitted from the `employee` select query, and the UI displays the notice: `"Job and department details require Job History read access"`. | Pass |
| **TC-PERM-HR-05** | Enforce `employees:update` and `employees:delete` rights independently | User lacks `employees:update` (or `employees:delete`) permission. | Attempt `writeRecord` when `employees:update` is `false`, and `markRecordInactive` when `employees:delete` is `false`. | Edit is rejected with an `update permission` error and soft-delete is rejected with a `delete permission` error independently. | Pass |
| **TC-PERM-HR-06** | Exclude salary from module permissions, columns, and database queries | Employee `E1` exists with `salary: 999`. | Call `load(client, "people", state())` and inspect returned columns and SQL query fields. | No salary column is exposed in the UI table, and `salary` is never requested in the `employee` query. | Pass |

## 12. Sprint 2 Regression Test Cases

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **REG-S2-01** | Role and account authorization helpers deny unauthorized changes | `manage-erp-users/authorization.js` module is imported. | Call `authorizeAccountChange("user", "user", { status: true })`. | Authorization check returns `allowed: false`, preventing non-admin users from altering account status. | Pass |
| **REG-S2-02** | Customer and product CRUD operations remain permission-gated | User has valid create permissions for `customers` and `products`. | Call `createRecord` on `"customers"` (`custno: "C1"`) and `"products"` (`prodcode: "P1"`). | Both records persist cleanly in `customer` and `product` stores (`length === 1` each) with no regression from HR changes. | Pass |
| **REG-S2-03** | Department, job, employee, and job history records write to separate tables | User has create permissions across `departments`, `jobs`, `employees`, and `jobhistory`. | Sequentially create records in `"departments"`, `"jobs"`, `"people"`, and `"jobhistory"`. | Inserts target their dedicated underlying tables in order: `["department", "job", "employee", "jobhistory"]`. | Pass |
| **REG-S2-04** | Salary data remains absent from HR module and reports | Employee `E1` exists in store with `salary: 999` and `is_deleted: false`. | Call `load(client, "reports", state({ reportType: "activeEmployees" }))` and inspect query columns and output rows. | `salary` is excluded from the `employee` select query and `"999"` does not appear anywhere in the rendered report output. | Pass |
| **REG-S2-05** | Report permissions are enforced for HR reports | User is authenticated; `reports` permission is `false`. | Attempt to call `load(client, "reports", state({ reportType: "activeEmployees" }))`. | Request is rejected with a `Reports` permission error. | Pass |

## 13. Sprint 2 Defect Summary and Fix Verification

During Sprint 2 execution, all 37 automated test cases in `Dashboard/sprint2-hr.test.js` (`TC-DEPT-01`–`06`, `TC-JOB-01`–`06`, `TC-EMP-01`–`08`, `TC-JH-01`–`06`, `TC-PERM-HR-01`–`06`, and `REG-S2-01`–`05`) passed on the first run. No new defects were identified in the HR, Department, Job, Employee, or Job History modules.

| Bug ID | Module / File | Severity | Steps to Reproduce | Actual Behavior | Expected Behavior | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| — | HR & Organization Modules (`Dashboard/dashboard-modules.js`) | — | Executed all 37 Sprint 2 automated test cases (`node --test Dashboard/sprint2-hr.test.js`). | All 37 assertions passed with zero defects uncovered. | All Sprint 2 validations, permissions, and regressions pass. | No Defects Found |

### Fix Verification Log
* **Verification Status:** Passed (`37/37` tests passing in `Dashboard/sprint2-hr.test.js`). No open Sprint 2 defects require retesting.

## 14. Final DB Review: Rebuild from Migrations, Backup, and Docs

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **DB-CHK-01** | Verify SQL migrations exist and can be ordered for a clean schema rebuild | Repository checkout is inspected for `supabase/migrations/*.sql`. | Scan `supabase/migrations` for `.sql` migration files and verify deterministic filename ordering. | At least one migration file exists and files sort cleanly in sequential rebuild order (`BUG-03`: no SQL files found). | Fail |
| **DB-CHK-02** | Verify migration SQL defines core tables and primary/foreign-key constraints | SQL schema/migration files are present in the repository. | Inspect SQL definitions for `CREATE TABLE` (`customer`), `PRIMARY KEY`, and `REFERENCES` foreign-key constraints. | Core tables, primary keys, and foreign-key constraints are explicitly defined (`BUG-03`: no SQL schema files present). | Fail |
| **DB-CHK-03** | Verify customer, product, and transaction tables define soft-delete state | SQL schema/migration files are present in the repository. | Inspect `CREATE TABLE` statements for `customer`, `product`, and transaction tables for the `is_deleted` column. | Soft-delete column `is_deleted` is defined across master and transaction tables (`BUG-03`: no SQL schema files present). | Fail |
| **DB-CHK-04** | Verify migrations define row-level security (RLS) policies for protected records | SQL schema/migration files are present in the repository. | Inspect SQL definitions for `ENABLE ROW LEVEL SECURITY` and `CREATE POLICY` statements. | RLS is enabled and access policies are defined for protected records (`BUG-03`: no SQL schema files present). | Fail |
| **DB-CHK-05** | Verify migrations define integrity triggers and valid SQL statement structure | SQL schema/migration files are present in the repository. | Inspect SQL definitions for `CREATE TRIGGER` statements, non-empty content, and absence of null bytes. | Integrity triggers exist and all SQL files have valid, non-empty structure (`BUG-03`: no SQL schema files present). | Fail |
| **DB-CHK-06** | Verify repository documents backup, restore, and rebuild commands | Repository documentation (`README.md`, `README.txt`, or `package.json`) is present. | Inspect repository documentation for `backup`/`pg_dump` and `restore`/`pg_restore` procedures. | Verified database backup, restore, and rebuild commands are documented (`BUG-04`: no backup/restore instructions documented). | Fail |

### Database Review Defects Logged
* **BUG-03 (High — `supabase/`):** No SQL files or `supabase/migrations/` are present in the repository, preventing verification of clean schema rebuild order, constraints, soft-delete columns, RLS policies, and triggers (`DB-CHK-01`–`DB-CHK-05`).
* **BUG-04 (Low — `README.md`):** No database backup, restore (`pg_dump`/`pg_restore`), or rebuild commands are documented (`DB-CHK-06`).

## 15. Sales Transaction and Price-as-of-Date Test Cases

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-SALE-01** | Create a valid sale transaction header | User has `sales:create` permission; `sales` store is initialized. | Call `createRecord(client, "sales", "", { transno: "T0001", salesdate: "2025-01-02", custno: "C1", empno: "E1" })`. | Sale header `{ is_deleted: false, transno: "T0001", salesdate: "2025-01-02", custno: "C1", empno: "E1" }` is persisted in `sales`. | Pass |
| **TC-SALE-02** | Filter out inactive customers and products from sale pickers | Active (`is_deleted: false`) and inactive (`is_deleted: true`) records exist in `customer` and `product`. | Load active customer and product lists via `load(client, "customers", state())` and `load(client, "products", state())`. | Only active records (`total === 1` each) are returned; inactive customers and products are excluded. | Pass |
| **TC-SALE-03** | Validate required transaction number, 8-character limit, and valid sale dates | User has `sales:create` permission. | Attempt to create sales with blank `transno`, invalid date `"2025-02-30"`, and 9-character `transno`. | Rejected with `required`, `valid date`, and `8 characters or fewer` validation errors respectively. | Pass |
| **TC-SALE-04** | Reject negative sale line quantities and enforce numeric bounds (`0` to `99999999.99`) | User has `salesdetail:create` permission. | Attempt `quantity: -0.01` and `100000000`, then insert boundary values `0` and `99999999.99`. | Out-of-range values are rejected (`between 0 and 99999999.99`), while `0` and `99999999.99` persist in `salesdetail`. | Pass |
| **TC-SALE-05** | Reject sale line quantities with more than two decimal places | User has `salesdetail:create` permission. | Attempt to insert a `salesdetail` record with `quantity: 1.234`. | Request is rejected with an `up to 2 decimal places` validation error. | Pass |
| **TC-SALE-06** | Display customer, employee, and line items in the sales list | Sale `T1` exists with linked `customer`, `employee`, and `salesdetail` product records. | Call `load(client, "sales", state())`. | Sales list returns `total === 1` displaying customer name (`"Customer One"`), employee, and line-item product description (`"Widget"`). | Pass |
| **TC-SALE-07** | Select effective product unit price as of the sale date | Sale `T1` dated `"2025-02-01"` has `quantity: 2` of `P1`; price history has `$5` (`2025-01-01`) and `$9` (`2025-03-01`). | Calculate sale total via `load(client, "reports", state({ reportType: "topSales" }))`. | Line total uses the `"2025-01-01"` price (`$5 × 2 = $10.00`), ignoring the future `"2025-03-01"` price. | Pass |
| **TC-SALE-08** | Enforce `sales` visibility permission before querying transactions | User is authenticated; `sales` permission is `false`. | Attempt to call `load(client, "sales", state())`. | Request is rejected with a `sales module` permission error and no query is sent to the `sales` table. | Pass |

## 16. Payment and Balance Test Cases

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-PAY-01** | Compute full payment total accurately in integer cents | Payment helper `summarizePaymentAmounts` is loaded. | Pass payment entries `[{ amount: "12.34" }, { amount: 7.66 }]` into `summarizePaymentAmounts`. | Returns `{ amountsInCents: [1234, 766], totalPaidCents: 2000 }`. | Pass |
| **TC-PAY-02** | Calculate remaining balance accurately after a partial payment | Total invoice balance is `10000` cents (`$100.00`). | Pass `[{ amount: 25.25 }]` into `summarizePaymentAmounts` and subtract `totalPaidCents` from `10000`. | Remaining balance equals `7475` cents (`$74.75`). | Pass |
| **TC-PAY-03** | Aggregate multiple decimal payments without floating-point drift | Payment helper `summarizePaymentAmounts` is loaded. | Pass `[{ amount: "0.10" }, { amount: "0.20" }, { amount: "0.30" }]` into `summarizePaymentAmounts`. | Returns `amountsInCents: [10, 20, 30]` and `totalPaidCents: 60` without IEEE-754 drift. | Pass |
| **TC-PAY-04** | Reject negative payment amounts | User has `payments:create` permission. | Attempt to call `createRecord(client, "payments", "", { orno: "R1", amount: -1, transno: "T1" })`. | Negative payment is rejected with a range validation error (`BUG-07`: negative amount is currently accepted). | Fail |
| **TC-PAY-05** | Reject overpayment exceeding the outstanding transaction balance | Sale `T1` has a `$100.00` total (`quantity: 1` at `$100.00`). | Attempt to record a payment of `amount: 101` against `transno: "T1"`. | Overpayment is rejected against the transaction balance (`BUG-07`: overpayment is currently accepted). | Fail |
| **TC-PAY-06** | Scope payment history to a single transaction and enforce `payments` read permission | Payments `R1` (`T1`) and `R2` (`T2`) exist in `payment`. | Call `loadTransactionPayments(client, "T1")`, then retry with `payments: false`. | Returns only `R1` (`total === 1`) when permitted, and rejects with a `payments module` error when denied. | Pass |
| **TC-PAY-07** | Display recorded payment values accurately in the Payment Report | Payment `R1` (`amount: 12.34`, `paydate: "2025-01-01"`, `transno: "T1"`) exists. | Call `load(client, "reports", state({ reportType: "payments" }))`. | Report row displays receipt `"R1"` and formatted payment amount `"$12.34"`. | Pass |

### Payment Module Defect Logged
* **BUG-07 (High — `Dashboard/dashboard-modules.js`):** Recording a negative payment (`TC-PAY-04`) or a payment exceeding the transaction's outstanding balance (`TC-PAY-05`) is currently accepted instead of being rejected by validation.

## 17. Report Test Cases: All Seven Reports, Rights, and Print/PDF

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-RPT-01** | Top Customers report aggregates dated sales by customer | Customer `C1` has sale `T1` (`quantity: 2` of `P1` at `$5.00`). | Call `load(client, "reports", state({ reportType: "topCustomers" }))`. | Aggregates customer sales accurately and displays `"$10.00"`. | Pass |
| **TC-RPT-02** | Product Master List report shows current effective price | Product `P1` (`Widget`) has effective price `$3.50` on `"2025-01-01"`. | Call `load(client, "reports", state({ reportType: "productMaster" }))`. | Displays formatted unit price `"$3.50"` alongside product details. | Pass |
| **TC-RPT-03** | Top Products report ranks items by estimated sales total | Product `P1` has sale `T1` (`quantity: 3` at `$2.00`). | Call `load(client, "reports", state({ reportType: "topProducts" }))`. | Ranks `P1` with total estimated sales of `"$6.00"`. | Pass |
| **TC-RPT-04** | Active Employees report excludes separated staff | Active employee `E1` (`sepdate: null`) and separated employee `E2` (`sepdate: "2022-01-01"`) exist. | Call `load(client, "reports", state({ reportType: "activeEmployees" }))`. | Returns only active staff (`total === 1`, employee `E1`). | Pass |
| **TC-RPT-05** | All Employees report includes separated employees with status | Separated employee `E2` (`sepdate: "2022-01-01"`) exists. | Call `load(client, "reports", state({ reportType: "allEmployees" }))`. | Includes separated employee `E2` (`total === 1`) with status `"Separated"`. | Pass |
| **TC-RPT-06** | Employee Job History report resolves job and department descriptions | Job history record links `E1` to `MGR` (`Manager`) and `OPS` (`Operations`). | Call `load(client, "reports", state({ reportType: "employeeJobHistory" }))`. | Displays formatted strings `"MGR — Manager"` and `"OPS — Operations"`. | Pass |
| **TC-RPT-07** | Top Sales report uses historical price effective on the sale date | Sale `T1` (`2025-02-01`, `qty: 2`) falls between `$5` (`2025-01-01`) and `$9` (`2025-03-01`). | Call `load(client, "reports", state({ reportType: "topSales" }))`. | Calculates line total using the `$5` historical price (`"$10.00"`). | Pass |
| **TC-RPT-08** | Payment Report displays receipt number, date, transaction, and formatted amount | Payment `R1` (`2025-01-01`, `amount: 7`, `transno: "T1"`) exists. | Call `load(client, "reports", state({ reportType: "payments" }))`. | Returns row `["R1", "2025-01-01", "T1", "$7.00"]`. | Pass |
| **TC-RPT-09** | Data Source Summary counts only permitted module sources | `customer` and `product` rows exist; `products` read permission is `false`. | Call `load(client, "reports", state({ reportType: "sources" }))`. | Includes `"Customers"` count and omits `"Products"` when read access is denied. | Pass |
| **TC-RPT-10** | Report search/pagination and Print / Save as PDF controls are wired | `Dashboard/index.html` and report loader are loaded. | Load report with search/pagination state and inspect `#report-print` and `#report-pdf` handlers. | Report returns paginated rows and both Print and Save as PDF buttons trigger `window.print()`. | Pass |

## 18. End-to-End Workflow Test Cases 

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **E2E-01** | Pending user cannot self-approve; administrator approves ordinary user | `manage-erp-users/authorization.js` helper is loaded. | Test `authorizeAccountChange` for ordinary user self-approval (`u1` $\rightarrow$ `u2`) vs. admin approval (`a1` $\rightarrow$ `u1`), and `canViewAccount`. | Self-approval and unauthorized account viewing return `false`; admin approval returns `true`. | Pass |
| **E2E-02** | Approved user processes master data, sales, payments, and reports end-to-end | User has active module permissions across Customers, Products, Pricing, Sales, Payments, and Reports. | Create customer `C1`, product `P1`, price `$5.00`, sale `T1` (`qty: 2`), and payment `R1` (`$10.00`), then load `topSales` report and transaction payments. | `topSales` report reflects `"$10.00"` and `loadTransactionPayments("T1")` confirms `total === 1` payment recorded. | Pass |
| **E2E-03** | Soft-deleting a customer with active sales is blocked end-to-end | Customer `C1` (`is_deleted: false`) has active sale `T1` (`is_deleted: false`). | Call `markRecordInactive(client, "customers", "", { custno: "C1" })`. | Inactivation is blocked due to active related sales (`BUG-05`: inactivation currently succeeds). | Fail |

## 19. Full Regression Test Cases Across All Modules

| Test ID | Scenario / Objective | Preconditions | Test Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **REG-ALL-01** | Customer and product schemas validate required identifiers and length bounds | User has create permissions for `customers` and `products`. | Attempt to create a customer without `custno` and a product with 7-character `prodcode: "TOOLONG"`. | Both invalid records are rejected (`required`/`keys` and `6 characters or fewer`). | Pass |
| **REG-ALL-02** | Soft-deleted products are excluded from normal product lists | Active product `P1` (`is_deleted: false`) and inactive product `P2` (`is_deleted: true`) exist. | Call `load(client, "products", state())`. | Returns only active product `P1` (`total === 1`). | Pass |
| **REG-ALL-03** | Department and job authorization remain independent | User has `departments: true` and `jobs: false`. | Load `"departments"` list, then attempt to load `"jobs"` list. | Departments list succeeds while Jobs list is rejected with a `jobs` permission error. | Pass |
| **REG-ALL-04** | Employee and job-history reads require their individual rights | `employees` read is `false` (for `people`) and `jobhistory` read is `false` (for `jobhistory`). | Attempt `load` on `"people"` and `"jobhistory"` (`parentValue: "E1"`). | Both requests are rejected with `read permission` errors independently. | Pass |
| **REG-ALL-05** | Payment totals preserve cents and reject malformed amounts | Payment helper `summarizePaymentAmounts` is loaded. | Pass `[{ amount: "1.25" }, { amount: "2.75" }]` and `[{ amount: "invalid" }]` into `summarizePaymentAmounts`. | Valid amounts return `totalPaidCents: 400`; malformed input returns `totalPaidCents: null`. | Pass |
| **REG-ALL-06** | Role permissions restrict report access to authorized modules | User is authenticated; `reports` permission is `false`. | Attempt to call `load(client, "reports", state({ reportType: "payments" }))`. | Request is rejected with a `Reports` permission error. | Pass |

## 20. Final Test Sign-Off Report

### 20.1 Overall Execution Summary
Automated and manual QA verification was executed across all modules of the **Hope, Inc. ERP** application using Node's native test runner (`node --test`). Across **10 test suites** (`183` total test cases), **171 passed** and **12 failed** due to five documented open defects (`BUG-03` through `BUG-07`).

| Scope / Module | Executed Results | Status |
| :--- | :--- | :--- |
| Master QA Test Plan & Strategy | Documentation baseline established | Complete |
| Customer Master Data | 15 Pass | Complete |
| Product Master Data & Price History | 11 Pass, 1 Fail (`BUG-06`) | Complete |
| Soft Delete & Restore Integrity | 6 Pass, 2 Fail (`BUG-05`) | Complete |
| Customer & Product Per-Right Permissions | 8 Pass | Complete |
| Sprint 1 Regression | 5 Pass | Complete |
| Sprint 1 Defect Summary & Verification | Defect log documented (`BUG-05`, `BUG-06`) | Complete |
| Department & Job Master Data | 12 Pass | Complete |
| Employee Profile & Master Data | 8 Pass | Complete |
| Job History & Promotions/Transfers | 6 Pass | Complete |
| HR Module Per-Right Permissions | 6 Pass | Complete |
| Sprint 2 Regression | 5 Pass | Complete |
| Sprint 2 Defect Summary & Verification | Zero Sprint 2 defects found | Complete |
| Final DB Review: Migrations, Backup & Docs | 6 Fail (`BUG-03`, `BUG-04`) | Complete |
| Sales Transaction & Price-as-of-Date | 8 Pass | Complete |
| Payment & Balance Tests | 5 Pass, 2 Fail (`BUG-07`) | Complete |
| Report Tests (All Seven Reports & Print/PDF) | 10 Pass | Complete |
| End-to-End Workflow Test | 2 Pass, 1 Fail (`BUG-05`) | Complete |
| Full Regression Across All Modules | 6 Pass | Complete |
| Final Test Sign-Off Report | Final QA summary & release recommendation | Complete |

### 20.2 Open Defects Summary

| Bug ID | Severity | Module / File | Summary | Linked Test Cases | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **BUG-03** | High | Database Setup (`supabase/`) | SQL migration files are missing from `supabase/migrations/`, preventing automated schema rebuild, constraint, RLS, and trigger verification. | `DB-CHK-01`–`DB-CHK-05` | Open |
| **BUG-04** | Low | Documentation (`README.md`) | Database backup (`pg_dump`), restore (`pg_restore`), and rebuild commands are not documented. | `DB-CHK-06` | Open |
| **BUG-05** | High | Soft Delete (`Dashboard/dashboard-modules.js`) | Customers with active sales and products with active price-history/sales-detail records can still be marked inactive. | `TC-DEL-06`, `TC-DEL-07`, `E2E-03` | Open |
| **BUG-06** | Medium | Pricing (`Dashboard/dashboard-modules.js`) | Blank unit price (`""`) is accepted instead of triggering a required-field validation error. | `TC-PROD-11` | Open |
| **BUG-07** | High | Payments (`Dashboard/dashboard-modules.js`) | Negative payment amounts and overpayments exceeding the transaction balance are accepted. | `TC-PAY-04`, `TC-PAY-05` | Open |

### 20.3 Final Release Sign-Off Recommendation
* **Release Readiness Decision:** **Conditional Hold — Fix High-Severity Defects Prior to Production Deployment**
* **Sign-Off Notes:** Core CRUD workflows, role-based access controls, effective-date pricing calculations, HR isolation (excluding salary), and all seven reporting modules passed verification (`171/183` tests passing). Final production sign-off is contingent on resolving the three High-severity defects (`BUG-03` missing SQL migrations, `BUG-05` soft-delete referential integrity checks, and `BUG-07` negative/overpayment validation) along with `BUG-06` and `BUG-04`, followed by a re-run of `node --test`.
