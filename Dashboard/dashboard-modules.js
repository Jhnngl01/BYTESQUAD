(() => {
  const pageSize = 10;
  const permissionRequests = new Map();
  const softDeleteUnavailable = new Set();
  const numberFormat = new Intl.NumberFormat();
  const decimalFormat = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const descriptions = {
    customers: "Customer accounts and verified payment terms.",
    products: "Product catalog details with current prices and their effective dates when pricing access is granted.",
    people: "Employee records with job history grouped by department. Multiple entries are assignments recorded over time; Started shows when each assignment took effect.",
    sales: "Sales transactions and their recorded line items.",
    payments: "Recorded payments and their linked transaction numbers.",
    pricing: "Historical product prices and effective dates.",
    organization: "Department and job directories. The schema does not define a reporting hierarchy.",
    reports: "Read-only business reports based on modules you are permitted to view."
  };

  const filters = {
    customers: [{
      key: "payterm",
      label: "Payment terms",
      options: ["COD", "30D", "45D"]
    }],
    products: [{
      key: "unit",
      label: "Unit",
      options: ["pc", "ea", "mtr", "pkg", "ltr"]
    }],
    people: [{
      key: "separation",
      label: "Employment status",
      options: [
        { value: "none", label: "No separation date" },
        { value: "recorded", label: "Separation date recorded" }
      ]
    }]
  };

  const specifications = {
    customers: {
      permission: "customers",
      table: "customer",
      select: "custno,custname,address,payterm",
      search: ["custno", "custname", "address"],
      sort: {
        customer: ["custno"],
        name: ["custname"],
        terms: ["payterm"]
      },
      defaultSort: { key: "name", ascending: true },
      columns: [
        { label: "Customer #", value: (row) => row.custno, sortKey: "customer" },
        { label: "Customer name", headerLabel: "Customer", value: (row) => row.custname, sortKey: "name" },
        { label: "Address", value: (row) => row.address },
        { label: "Payment terms", headerLabel: "Payment", value: (row) => row.payterm, sortKey: "terms" }
      ],
      actions: {
        table: "customer",
        permission: "customers",
        keys: ["custno"],
        createFields: [
          { key: "custno", label: "Customer #", type: "text", maxLength: 5, nullable: false },
          { key: "custname", label: "Customer name", type: "text", maxLength: 20 },
          { key: "address", label: "Address", type: "text", maxLength: 50 },
          { key: "payterm", label: "Payment terms", type: "select", options: ["COD", "30D", "45D"] }
        ],
        fields: [
          { key: "custname", label: "Customer name", type: "text", maxLength: 20 },
          { key: "address", label: "Address", type: "text", maxLength: 50 },
          { key: "payterm", label: "Payment terms", type: "select", options: ["COD", "30D", "45D"] }
        ]
      }
    },
    products: {
      permission: "products",
      table: "product",
      select: "prodcode,description,unit",
      search: ["prodcode", "description"],
      sort: {
        code: ["prodcode"],
        description: ["description"],
        unit: ["unit"]
      },
      defaultSort: { key: "description", ascending: true },
      columns: [
        { label: "Product code", value: (row) => row.prodcode, sortKey: "code" },
        { label: "Description", value: (row) => row.description, sortKey: "description" },
        { label: "Unit", value: (row) => row.unit, sortKey: "unit" }
      ],
      actions: {
        table: "product",
        permission: "products",
        keys: ["prodcode"],
        createFields: [
          { key: "prodcode", label: "Product code", type: "text", maxLength: 6, nullable: false },
          { key: "description", label: "Description", type: "text", maxLength: 30 },
          { key: "unit", label: "Unit", type: "select", options: ["pc", "ea", "mtr", "pkg", "ltr"] }
        ],
        fields: [
          { key: "description", label: "Description", type: "text", maxLength: 30 },
          { key: "unit", label: "Unit", type: "select", options: ["pc", "ea", "mtr", "pkg", "ltr"] }
        ]
      }
    },
    people: {
      permission: "employees",
      table: "employee",
      select: "empno,firstname,lastname,hiredate,sepdate",
      dateField: "hiredate",
      search: ["empno", "firstname", "lastname"],
      sort: {
        employee: ["empno"],
        first: ["firstname"],
        name: ["lastname", "firstname"],
        hired: ["hiredate"],
        separated: ["sepdate"]
      },
      defaultSort: { key: "name", ascending: true },
      columns: [
        { label: "Employee #", value: (row) => row.empno, sortKey: "employee" },
        { label: "First name", value: (row) => row.firstname, sortKey: "first" },
        { label: "Last name", value: (row) => row.lastname, sortKey: "name" },
        { label: "Hire date", value: (row) => row.hiredate, sortKey: "hired" },
        { label: "Separation date", value: (row) => row.sepdate, sortKey: "separated" }
      ],
      actions: {
        table: "employee",
        permission: "employees",
        keys: ["empno"],
        createFields: [
          { key: "empno", label: "Employee #", type: "text", maxLength: 5, nullable: false },
          { key: "firstname", label: "First name", type: "text", maxLength: 15 },
          { key: "lastname", label: "Last name", type: "text", maxLength: 15 },
          { key: "hiredate", label: "Hire date", type: "date" },
          { key: "sepdate", label: "Separation date", type: "date" }
        ],
        fields: [
          { key: "firstname", label: "First name", type: "text", maxLength: 15 },
          { key: "lastname", label: "Last name", type: "text", maxLength: 15 },
          { key: "hiredate", label: "Hire date", type: "date" },
          { key: "sepdate", label: "Separation date", type: "date" }
        ]
      }
    },
    sales: {
      permission: "sales",
      table: "sales",
      select: "transno,salesdate,custno,empno,customer(custname),employee(firstname,lastname),salesdetail(prodcode,quantity,product(description))",
      activeRelations: ["customer", "employee", "salesdetail", "salesdetail.product"],
      dateField: "salesdate",
      search: ["transno", "custno", "empno"],
      sort: {
        transaction: ["transno"],
        date: ["salesdate"],
        customer: ["custno"],
        employee: ["empno"]
      },
      defaultSort: { key: "date", ascending: false },
      columns: [
        { label: "Transaction #", value: (row) => row.transno, sortKey: "transaction" },
        { label: "Sale date", value: (row) => row.salesdate, sortKey: "date" },
        { label: "Customer", value: (row) => row.customer?.custname || row.custno, sortKey: "customer" },
        { label: "Employee", value: (row) => [row.employee?.firstname, row.employee?.lastname].filter(Boolean).join(" ") || row.empno, sortKey: "employee" },
        {
          label: "Line items",
          renderer: "line-items",
          value: (row) => Array.isArray(row.salesdetail)
            ? row.salesdetail.map((item) => ({
                productCode: item.prodcode,
              description: item.product?.description ?? null,
                quantity: item.quantity == null || !Number.isFinite(Number(item.quantity))
                  ? "—"
                  : numberFormat.format(Number(item.quantity))
              }))
            : []
        }
      ],
      actions: {
        table: "sales",
        permission: "sales",
        keys: ["transno"],
        createFields: [
          { key: "transno", label: "Transaction #", type: "text", maxLength: 8, nullable: true, readOnly: true },
          { key: "salesdate", label: "Sale date", type: "date", nullable: false },
          { key: "custno", label: "Customer #", type: "text", maxLength: 5 },
          { key: "empno", label: "Employee #", type: "text", maxLength: 5 }
        ],
        fields: [
          { key: "salesdate", label: "Sale date", type: "date" },
          { key: "custno", label: "Customer #", type: "text", maxLength: 5 },
          { key: "empno", label: "Employee #", type: "text", maxLength: 5 }
        ]
      }
    },
    payments: {
      permission: "payments",
      table: "payment",
      select: "orno,paydate,amount,transno",
      dateField: "paydate",
      search: ["orno", "transno"],
      sort: {
        receipt: ["orno"],
        date: ["paydate"],
        amount: ["amount"],
        transaction: ["transno"]
      },
      defaultSort: { key: "date", ascending: false },
      columns: [
        { label: "Payment #", value: (row) => row.orno, sortKey: "receipt" },
        { label: "Payment date", value: (row) => row.paydate, sortKey: "date" },
        { label: "Amount", value: (row) => row.amount == null ? null : decimalFormat.format(Number(row.amount)), sortKey: "amount" },
        { label: "Transaction #", value: (row) => row.transno, sortKey: "transaction" }
      ],
      actions: {
        table: "payment",
        permission: "payments",
        keys: ["orno"],
        createFields: [
          { key: "orno", label: "Receipt #", type: "text", maxLength: 8, nullable: true, readOnly: true },
          { key: "paydate", label: "Payment date", type: "date", nullable: false },
          { key: "amount", label: "Amount", type: "number", min: 0.01, max: 99999999.99, step: 0.01, scale: 2, nullable: false },
          { key: "transno", label: "Transaction #", type: "text", maxLength: 8 }
        ],
        fields: [
          { key: "paydate", label: "Payment date", type: "date" },
          { key: "amount", label: "Amount", type: "number", min: -99999999.99, max: 99999999.99, step: 0.01, scale: 2 },
          { key: "transno", label: "Transaction #", type: "text", maxLength: 8 }
        ]
      }
    },
    pricing: {
      permission: "pricing",
      table: "pricehist",
      select: "effdate,prodcode,unitprice,product(description)",
      activeRelations: ["product"],
      parentField: "prodcode",
      dateField: "effdate",
      search: ["prodcode"],
      sort: {
        date: ["effdate"],
        product: ["prodcode"],
        price: ["unitprice"]
      },
      defaultSort: { key: "date", ascending: false },
      columns: [
        { label: "Effective date", value: (row) => row.effdate, sortKey: "date" },
        { label: "Product", value: (row) => row.product?.description ? `${row.prodcode} (${row.product.description})` : row.prodcode, sortKey: "product" },
        { label: "Unit price", value: (row) => row.unitprice == null ? null : decimalFormat.format(Number(row.unitprice)), sortKey: "price" }
      ],
      actions: {
        table: "pricehist",
        permission: "pricing",
        keys: ["effdate", "prodcode"],
        createFields: [
          { key: "effdate", label: "Effective date", type: "date", nullable: false },
          { key: "prodcode", label: "Product code", type: "text", maxLength: 6, nullable: false },
          { key: "unitprice", label: "Unit price", type: "number", min: 0.01, max: 99999999.99, step: 0.01, scale: 2 }
        ],
        fields: [
          { key: "effdate", label: "Effective date", type: "date", nullable: false },
          { key: "unitprice", label: "Unit price", type: "number", min: 0.01, max: 99999999.99, step: 0.01, scale: 2 }
        ]
      }
    }
  };

  const relatedSpecifications = {
    jobhistory: {
      permission: "jobhistory",
      table: "jobhistory",
      select: "empno,jobcode,effdate,deptcode,job(jobdesc),department(deptname)",
      activeRelations: ["job", "department"],
      search: ["jobcode", "deptcode"],
      sort: { date: ["effdate"], job: ["jobcode"], department: ["deptcode"] },
      defaultSort: { key: "date", ascending: false },
      parentField: "empno",
      columns: [
        { label: "Effective date", value: (row) => row.effdate, sortKey: "date" },
        { label: "Job", value: (row) => row.job?.jobdesc ? `${row.jobcode} — ${row.job.jobdesc}` : row.jobcode, sortKey: "job" },
        { label: "Department", value: (row) => row.department?.deptname ? `${row.deptcode} — ${row.department.deptname}` : row.deptcode, sortKey: "department" }
      ],
      actions: {
        table: "jobhistory",
        permission: "jobhistory",
        keys: ["empno", "jobcode", "effdate"],
        createFields: [
          { key: "empno", label: "Employee #", type: "text", maxLength: 5, nullable: false, readOnly: true },
          { key: "change_type", label: "Employment change type", type: "select", options: ["Promotion", "Department Transfer", "Position Change", "Salary Adjustment", "Other"] },
          { key: "jobcode", label: "New job position", type: "text", maxLength: 4, nullable: false },
          { key: "effdate", label: "Effective date", type: "date", nullable: false },
          { key: "deptcode", label: "New department code", type: "text", maxLength: 4 },
          { key: "reason", label: "Reason or remarks", type: "text", maxLength: 500 }
        ],
        fields: [
          { key: "change_type", label: "Employment change type", type: "select", options: ["Promotion", "Department Transfer", "Position Change", "Salary Adjustment", "Other"] },
          { key: "effdate", label: "Effective date", type: "date", nullable: false },
          { key: "jobcode", label: "New job position", type: "text", maxLength: 4, nullable: false },
          { key: "deptcode", label: "New department code", type: "text", maxLength: 4 },
          { key: "reason", label: "Reason or remarks", type: "text", maxLength: 500 }
        ]
      }
    },
    salesdetail: {
      permission: "salesdetail",
      table: "salesdetail",
      select: "transno,prodcode,quantity,unitprice,subtotal,product(description)",
      activeRelations: ["product"],
      search: ["prodcode"],
      sort: { product: ["prodcode"], quantity: ["quantity"] },
      defaultSort: { key: "product", ascending: true },
      parentField: "transno",
      columns: [
        { label: "Product", value: (row) => row.product?.description ?? row.prodcode, sortKey: "product" },
        { label: "Product code", value: (row) => row.prodcode },
        { label: "Quantity", value: (row) => row.quantity, sortKey: "quantity" },
        { label: "Unit price", value: (row) => row.unitprice == null ? null : decimalFormat.format(Number(row.unitprice)) },
        { label: "Subtotal", value: (row) => row.subtotal == null ? null : decimalFormat.format(Number(row.subtotal)) }
      ],
      actions: {
        table: "salesdetail",
        permission: "salesdetail",
        keys: ["transno", "prodcode"],
        createFields: [
          { key: "transno", label: "Transaction #", type: "text", maxLength: 8, nullable: false },
          { key: "prodcode", label: "Product code", type: "text", maxLength: 6, nullable: false },
          { key: "quantity", label: "Quantity", type: "number", min: 0, max: 99999999.99, step: 0.01, scale: 2 }
        ],
        fields: [
          { key: "prodcode", label: "Product code", type: "text", maxLength: 6, nullable: false },
          { key: "quantity", label: "Quantity", type: "number", min: 0, max: 99999999.99, step: 0.01, scale: 2 }
        ]
      }
    }
  };

  function displayValue(value) {
    return value == null || value === "" ? "—" : String(value);
  }

  function throwIfError(result) {
    if (result.error) throw result.error;
    return result;
  }

  function missingSoftDeleteRelation(error) {
    if (error?.code !== "42703") return null;
    const message = [error.message, error.details].filter(Boolean).join(" ");
    const match = /column\s+((?:[A-Za-z_][\w]*\.)*)is_deleted\s+does not exist/i.exec(message);
    return match ? match[1].slice(0, -1) || null : null;
  }

  function matchingActiveTarget(relation, targets) {
    if (!relation) return null;
    const name = relation.split(".").pop();
    return targets.find((target) => {
      const targetName = target.split(".").pop();
      return target === relation || targetName === name || new RegExp(`^${targetName}_\\d+$`).test(name);
    }) ?? null;
  }

  async function queryWithActiveFilters(targets, buildQuery) {
    const unavailable = new Set(targets.filter((target) =>
      softDeleteUnavailable.has(target.split(".").pop())
    ));
    while (true) {
      const result = await buildQuery(unavailable);
      if (!result.error) {
        const missingTables = [...new Set([...unavailable].map((target) => target.split(".").pop()))];
        return { ...result, missingSoftDeleteTables: missingTables };
      }

      const relation = missingSoftDeleteRelation(result.error);
      const target = matchingActiveTarget(relation, targets);
      if (!target || unavailable.has(target)) throw result.error;
      unavailable.add(target);
      softDeleteUnavailable.add(target.split(".").pop());
    }
  }

  function softDeleteNotice(tables) {
    if (!tables.length) return "";
    const missingTables = [...new Set(tables)];
    return `Live schema differs from HopeDB_audit.sql.txt: the is_deleted column is missing from ${missingTables.join(", ")}. Supabase permissions remain enforced, but inactive rows cannot be filtered and Delete/Restore actions are unavailable for these records.`;
  }

  function combineNotices(...notices) {
    return notices.filter(Boolean).join(" ");
  }

  function hasModulePermission(client, moduleKey, action = "read", refresh = false) {
    const requestKey = `${moduleKey}:${action}`;
    if (refresh) permissionRequests.delete(requestKey);
    if (!permissionRequests.has(requestKey)) {
      permissionRequests.set(requestKey, (async () => {
        const result = throwIfError(await client.rpc("hope_has_module_permission", {
          p_module_key: moduleKey,
          p_action: action
        }));
        if (typeof result.data !== "boolean") {
          throw new TypeError("The module permission check returned an invalid response.");
        }
        return result.data;
      })().catch((error) => {
        permissionRequests.delete(requestKey);
        throw error;
      }));
    }
    return permissionRequests.get(requestKey);
  }

  function hasReadPermission(client, moduleKey, refresh = false) {
    return hasModulePermission(client, moduleKey, "read", refresh);
  }

  async function getAccessibleModules(client, role) {
    const definitions = Object.freeze([
      { view: "customers", permission: "customers", title: "Customers", description: "Customer accounts and verified payment terms." },
      { view: "products", permission: "products", title: "Products", description: "Product catalog and current pricing information." },
      { view: "people", permission: "employees", title: "Human Resources", description: "Employee records and employment history." },
      { view: "sales", permission: "sales", title: "Sales", description: "Sales transactions and their recorded line items." },
      { view: "reports", permission: "reports", title: "Reports", description: "Read-only reports based on permitted business data." }
    ]);
    const entries = await Promise.all(definitions.map(async (definition) => {
      try {
        return [definition, await hasReadPermission(client, definition.permission, true)];
      } catch (error) {
        console.error(`Could not verify ${definition.title} access.`, error);
        return [definition, false];
      }
    }));
    const modules = entries.filter(([, allowed]) => allowed).map(([definition]) => definition);
    if (role === "admin" || role === "superadmin") {
      modules.push({
        view: "users",
        permission: "user_management",
        title: "User Management",
        description: "Manage workspace accounts and assigned module rights."
      });
    }
    return modules;
  }

  function paymentAmountCents(value) {
    if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "string" && !value.trim())) {
      return null;
    }
    const amount = Number(value);
    if (!Number.isFinite(amount)) return null;
    const cents = Math.round(amount * 100);
    return Math.abs(amount * 100 - cents) < 0.000001 ? cents : null;
  }

  function summarizePaymentAmounts(records) {
    if (!Array.isArray(records)) throw new TypeError("Payment records must be an array.");
    const amountsInCents = records.map((record) => paymentAmountCents(record?.amount));
    return {
      amountsInCents,
      totalPaidCents: amountsInCents.every((amount) => amount !== null)
        ? amountsInCents.reduce((total, amount) => total + amount, 0)
        : null
    };
  }

  async function getActionAccess(client, config) {
    if (!config) return null;
    const access = { canCreate: false, canUpdate: false, canDelete: false, notice: "" };
    const notices = [];
    for (const action of ["create", "update", "delete"]) {
      try {
        access[`can${action[0].toUpperCase()}${action.slice(1)}`] = await hasModulePermission(client, config.permission, action);
      } catch (error) {
        console.error(`Could not verify ${action} permission for the ${config.permission} module.`, error);
        notices.push(`${action[0].toUpperCase()}${action.slice(1)} actions are hidden because permission could not be verified: ${error.message || "permission check failed"}.`);
      }
    }
    access.notice = notices.join(" ");
    return access;
  }

  function makeActionRows(records, columns, rows, config) {
    if (!config) return null;
    return records.map((record, index) => ({
      table: config.table,
      permission: config.permission,
      keys: Object.fromEntries(config.keys.map((key) => [key, record[key]])),
      fields: config.fields.map((field) => ({ ...field, value: record[field.key] ?? "" })),
      isDeleted: record.is_deleted === true,
      title: columns.map((column, columnIndex) => {
        if (columnIndex < 2) return rows[index][columnIndex];
        return null;
      }).filter(Boolean).join(" · ") || config.table,
      details: columns.map((column, columnIndex) => ({
        label: column.label,
        value: rows[index][columnIndex],
        renderer: column.renderer
      }))
    }));
  }

  function entityLabelForTable(table) {
    return {
      customer: "customer",
      product: "product",
      employee: "employee",
      sales: "sale",
      payment: "payment",
      pricehist: "price history entry",
      job: "job title",
      department: "department",
      jobhistory: "job history entry",
      salesdetail: "sales line item"
    }[table] ?? table;
  }

  function actionConfigFor(moduleKey, organizationType) {
    if (moduleKey === "organization") {
      return organizationType === "jobs"
        ? {
            table: "job",
            permission: "jobs",
            keys: ["jobcode"],
            entityLabel: "job title",
            createFields: [
              { key: "jobcode", label: "Job code", type: "text", maxLength: 4, nullable: false },
              { key: "jobdesc", label: "Job description", type: "text", maxLength: 20 }
            ],
            fields: [
              { key: "jobcode", label: "Job code", type: "text", maxLength: 4, readOnly: true },
              { key: "jobdesc", label: "Job description", type: "text", maxLength: 20 }
            ]
          }
        : {
            table: "department",
            permission: "departments",
            keys: ["deptcode"],
          entityLabel: "department",
            createFields: [
              { key: "deptcode", label: "Department code", type: "text", maxLength: 3, nullable: false },
              { key: "deptname", label: "Department name", type: "text", maxLength: 20 }
            ],
            fields: [{ key: "deptname", label: "Department name", type: "text", maxLength: 20 }]
          };
    }
    const config = specifications[moduleKey]?.actions ?? relatedSpecifications[moduleKey]?.actions ?? null;
    return config ? { ...config, entityLabel: config.entityLabel ?? entityLabelForTable(config.table) } : null;
  }

  function filterActiveRecord(query, table) {
    return softDeleteUnavailable.has(table) ? query : query.or("is_deleted.is.null,is_deleted.eq.false");
  }

  function validateFieldValue(field, rawValue) {
    if (rawValue === "" || rawValue == null) {
      if (field.nullable === false) throw new TypeError(`${field.label} is required.`);
      return null;
    }
    if (field.type === "number") {
      const number = Number(rawValue);
      if (!Number.isFinite(number) || number < field.min || number > field.max) {
        throw new TypeError(`${field.label} must be between ${field.min} and ${field.max}.`);
      }
      if (field.scale != null && Number(number.toFixed(field.scale)) !== number) {
        throw new TypeError(`${field.label} supports up to ${field.scale} decimal places.`);
      }
      return number;
    }
    if (field.type === "date") {
      const date = new Date(`${rawValue}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(rawValue)) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== rawValue) {
        throw new TypeError(`${field.label} must be a valid date.`);
      }
      return String(rawValue);
    }
    const value = String(rawValue);
    if (field.maxLength && value.length > field.maxLength) {
      throw new TypeError(`${field.label} must be ${field.maxLength} characters or fewer.`);
    }
    if (field.options && !field.options.includes(value)) {
      throw new TypeError(`${field.label} is not an allowed value.`);
    }
    return value;
  }

  async function writeRecord(client, moduleKey, organizationType, keys, values) {
    const config = actionConfigFor(moduleKey, organizationType);
    if (!config) throw new Error("This module does not support record actions.");
    if (!await hasModulePermission(client, config.permission, "read", true)) {
      throw new Error(`You no longer have read permission for ${moduleKey}.`);
    }
    if (!await hasModulePermission(client, config.permission, "update", true)) {
      throw new Error(`You do not have update permission for ${moduleKey}.`);
    }
    if (!keys || config.keys.some((key) => keys[key] == null || keys[key] === "")) {
      throw new TypeError("The record key is incomplete.");
    }
    if (!values || typeof values !== "object" || Array.isArray(values)) {
      throw new TypeError("The edited values are invalid.");
    }
    const fieldMap = new Map(config.fields.filter((field) => !field.readOnly).map((field) => [field.key, field]));
    const updates = {};
    for (const [key, rawValue] of Object.entries(values)) {
      const field = fieldMap.get(key);
      if (!field) throw new TypeError(`The field ${key} cannot be edited.`);
      updates[key] = validateFieldValue(field, rawValue);
    }
    if (!Object.keys(updates).length) throw new TypeError("No editable values were provided.");

    if (moduleKey === "people") {
      const hireDate = updates.hiredate ?? null;
      const separationDate = updates.sepdate ?? null;
      if (hireDate && separationDate && separationDate < hireDate) {
        throw new TypeError("Separation date cannot be earlier than hire date.");
      }
      const result = throwIfError(await client.rpc("update_erp_employee", {
        p_empno: String(keys.empno ?? "").trim(),
        p_firstname: updates.firstname,
        p_lastname: updates.lastname,
        p_hiredate: hireDate,
        p_sepdate: separationDate
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The employee was not updated.");
      }
      return true;
    }

    if (moduleKey === "jobhistory") {
      const oldEffDate = String(keys.effdate ?? "").trim();
      const result = throwIfError(await client.rpc("update_erp_job_history", {
        p_empno: String(keys.empno ?? "").trim(),
        p_old_effdate: oldEffDate,
        p_jobcode: updates.jobcode,
        p_effdate: updates.effdate ?? oldEffDate,
        p_deptcode: updates.deptcode ?? null,
        p_change_type: updates.change_type ?? null,
        p_previous_jobcode: updates.previous_jobcode ?? null,
        p_previous_deptcode: updates.previous_deptcode ?? null,
        p_previous_salary: updates.previous_salary ?? null,
        p_new_salary: updates.new_salary ?? null,
        p_reason: updates.reason ?? null
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The job history entry was not updated.");
      }
      return true;
    }

    if (moduleKey === "salesdetail") {
      const result = throwIfError(await client.rpc("update_erp_sales_detail", {
        p_transno: String(keys.transno ?? "").trim(),
        p_prodcode: String(keys.prodcode ?? "").trim(),
        p_quantity: updates.quantity
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The sales detail was not updated.");
      }
      return true;
    }

    if (moduleKey === "organization" && organizationType === "jobs") {
      const result = throwIfError(await client.rpc("update_erp_job", {
        p_jobcode: String(keys.jobcode ?? "").trim(),
        p_jobdesc: updates.jobdesc
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The job was not updated.");
      }
      return true;
    }

    if (moduleKey === "organization" && organizationType === "departments") {
      const result = throwIfError(await client.rpc("update_erp_department", {
        p_deptcode: String(keys.deptcode ?? "").trim(),
        p_deptname: updates.deptname
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The department was not updated.");
      }
      return true;
    }

    if (moduleKey === "products") {
      const result = throwIfError(await client.rpc("update_erp_product", {
        p_prodcode: String(keys.prodcode ?? "").trim(),
        p_description: updates.description ?? null,
        p_unit: updates.unit ?? null
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The product was not updated.");
      }
      return true;
    }

    if (moduleKey === "pricing") {
      const oldEffDate = String(keys.effdate ?? "").trim();
      const productCode = String(keys.prodcode ?? "").trim();
      const result = throwIfError(await client.rpc("update_erp_price_history", {
        p_prodcode: productCode,
        p_old_effdate: oldEffDate,
        p_effdate: updates.effdate ?? oldEffDate,
        p_unitprice: updates.unitprice
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The price history entry was not updated.");
      }
      return true;
    }

    if (moduleKey === "customers") {
      const customerNo = String(keys.custno ?? "").trim();
      const result = throwIfError(await client.rpc("update_erp_customer", {
        p_custno: customerNo,
        p_custname: updates.custname ?? null,
        p_address: updates.address ?? null,
        p_payterm: updates.payterm ?? null
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The customer was not updated.");
      }
      return true;
    }

    let query = filterActiveRecord(client.from(config.table).update(updates), config.table);
    for (const key of config.keys) query = query.eq(key, keys[key]);
    const result = throwIfError(await query.select(config.keys.join(",")));
    if (!Array.isArray(result.data) || !result.data.length) {
      throw new Error("The record was not updated. It may no longer be active or your permissions may have changed.");
    }
    return true;
  }

  async function createRecord(client, moduleKey, organizationType, values) {
    const config = actionConfigFor(moduleKey, organizationType);
    if (!config?.createFields?.length) throw new Error("This module does not support creating records.");
    if (!await hasModulePermission(client, config.permission, "read", true)) {
      throw new Error(`You no longer have read permission for ${moduleKey}.`);
    }
    if (!await hasModulePermission(client, config.permission, "create", true)) {
      throw new Error(`You do not have create permission for ${moduleKey}.`);
    }
    if (!values || typeof values !== "object" || Array.isArray(values)) {
      throw new TypeError("The new record values are invalid.");
    }
    const fieldMap = new Map(config.createFields.map((field) => [field.key, field]));
    for (const key of Object.keys(values)) {
      if (moduleKey === "sales" && key === "salesdetails") continue;
      if (moduleKey === "payments" && ["payment_method", "payment_reference", "payment_remarks"].includes(key)) continue;
      if (!fieldMap.has(key)) throw new TypeError(`The field ${key} cannot be created.`);
    }
    const record = Object.fromEntries(config.createFields.map((field) => [
      field.key,
      validateFieldValue(field, values[field.key])
    ]));
    if (!["sales", "payments"].includes(moduleKey) && config.keys.some((key) => record[key] == null || record[key] === "")) {
      throw new TypeError("All required record keys must be provided.");
    }

    if (moduleKey === "sales") {
      const details = Array.isArray(values.salesdetails) ? values.salesdetails : [];
      const result = throwIfError(await client.rpc("create_erp_sale", {
        p_salesdate: record.salesdate,
        p_custno: record.custno,
        p_empno: record.empno,
        p_details: details
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The sales transaction was not created.");
      }
      return true;
    }

    if (moduleKey === "payments") {
      const result = throwIfError(await client.rpc("record_erp_payment", {
        p_transno: record.transno,
        p_paydate: record.paydate,
        p_amount: record.amount,
        p_method: values.payment_method || "Cash",
        p_reference: values.payment_reference ?? null,
        p_remarks: values.payment_remarks ?? null
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The payment was not recorded.");
      }
      return true;
    }

    if (moduleKey === "people") {
      const result = throwIfError(await client.rpc("create_erp_employee", {
        p_empno: record.empno,
        p_firstname: record.firstname,
        p_lastname: record.lastname,
        p_hiredate: record.hiredate ?? null,
        p_sepdate: record.sepdate ?? null
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The employee was not registered.");
      }
      return true;
    }

    if (moduleKey === "jobhistory") {
      const result = throwIfError(await client.rpc("create_erp_job_history", {
        p_empno: record.empno,
        p_jobcode: record.jobcode,
        p_effdate: record.effdate,
        p_deptcode: record.deptcode ?? null,
        p_change_type: record.change_type ?? null,
        p_previous_jobcode: record.previous_jobcode ?? null,
        p_previous_deptcode: record.previous_deptcode ?? null,
        p_previous_salary: record.previous_salary ?? null,
        p_new_salary: record.new_salary ?? null,
        p_reason: record.reason ?? null
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The job history entry was not created.");
      }
      return true;
    }

    if (moduleKey === "salesdetail") {
      const result = throwIfError(await client.rpc("add_erp_sales_detail", {
        p_transno: record.transno,
        p_prodcode: record.prodcode,
        p_quantity: record.quantity
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The sales detail was not created.");
      }
      return true;
    }

    if (moduleKey === "organization" && organizationType === "jobs") {
      const result = throwIfError(await client.rpc("create_erp_job", {
        p_jobcode: record.jobcode,
        p_jobdesc: record.jobdesc
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The job was not created.");
      }
      return true;
    }

    if (moduleKey === "organization" && organizationType === "departments") {
      const result = throwIfError(await client.rpc("create_erp_department", {
        p_deptcode: record.deptcode,
        p_deptname: record.deptname
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The department was not created.");
      }
      return true;
    }

    if (moduleKey === "products") {
      const result = throwIfError(await client.rpc("create_erp_product", {
        p_prodcode: record.prodcode,
        p_description: record.description ?? null,
        p_unit: record.unit ?? null
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The product was not created.");
      }
      return true;
    }

    if (moduleKey === "pricing") {
      const result = throwIfError(await client.rpc("create_erp_price_history", {
        p_prodcode: record.prodcode,
        p_effdate: record.effdate,
        p_unitprice: record.unitprice
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The price history entry was not created.");
      }
      return true;
    }

    if (moduleKey === "customers") {
      const result = throwIfError(await client.rpc("create_erp_customer", {
        p_custno: record.custno,
        p_custname: record.custname ?? null,
        p_address: record.address ?? null,
        p_payterm: record.payterm ?? null
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The customer was not created.");
      }
      return true;
    }

    const result = throwIfError(await client.from(config.table).insert(record).select(config.keys.join(",")));
    if (!Array.isArray(result.data) || !result.data.length) {
      throw new Error("The record was not created. Your permissions may have changed or a required value may be missing.");
    }
    return true;
  }

  async function markRecordInactive(client, moduleKey, organizationType, keys) {
    const config = actionConfigFor(moduleKey, organizationType);
    if (!config) throw new Error("This module does not support record actions.");
    if (softDeleteUnavailable.has(config.table)) {
      throw new Error(`Marking records inactive is unavailable because ${config.table}.is_deleted is missing from the live schema.`);
    }
    const canRead = await hasModulePermission(client, config.permission, "read", true);
    const canUpdate = await hasModulePermission(client, config.permission, "update", true);
    const canDelete = await hasModulePermission(client, config.permission, "delete", true);
    if (moduleKey === "organization" && ["jobs", "departments"].includes(organizationType)) {
      if (!canRead || !canDelete) {
        throw new Error(`You need read and delete permission to remove ${organizationType} records.`);
      }
    } else if (moduleKey === "people") {
      if (!canRead || !canDelete) {
        throw new Error("You need read and delete permission to archive employee records.");
      }
    } else if (moduleKey === "products") {
      if (!canRead || !canDelete) {
        throw new Error(`You need read and delete permission to remove ${moduleKey} records.`);
      }
    } else if (!canRead || !canUpdate || !canDelete) {
      throw new Error(`You need read permission and both update and delete permission to mark ${moduleKey} records inactive.`);
    }
    if (!keys || config.keys.some((key) => keys[key] == null || keys[key] === "")) {
      throw new TypeError("The record key is incomplete.");
    }
    if (moduleKey === "salesdetail") {
      const result = throwIfError(await client.rpc("delete_erp_sales_detail", {
        p_transno: String(keys.transno ?? "").trim(),
        p_prodcode: String(keys.prodcode ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The sales detail was not removed.");
      }
      return true;
    }

    if (moduleKey === "people") {
      const result = throwIfError(await client.rpc("archive_erp_employee", {
        p_empno: String(keys.empno ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The employee was not archived.");
      }
      return true;
    }

    if (moduleKey === "organization" && organizationType === "jobs") {
      const result = throwIfError(await client.rpc("soft_delete_erp_job", {
        p_jobcode: String(keys.jobcode ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The job was not removed.");
      }
      return true;
    }

    if (moduleKey === "organization" && organizationType === "departments") {
      const result = throwIfError(await client.rpc("soft_delete_erp_department", {
        p_deptcode: String(keys.deptcode ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The department was not removed.");
      }
      return true;
    }

    if (moduleKey === "products") {
      const result = throwIfError(await client.rpc("soft_delete_erp_product", {
        p_prodcode: String(keys.prodcode ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The product was not deleted.");
      }
      return true;
    }

    if (moduleKey === "pricing") {
      const result = throwIfError(await client.rpc("delete_erp_price_history", {
        p_prodcode: String(keys.prodcode ?? "").trim(),
        p_effdate: String(keys.effdate ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The price history entry was not removed.");
      }
      return true;
    }

    if (moduleKey === "customers") {
      const customerNo = String(keys.custno ?? "").trim();
      const result = throwIfError(await client.rpc("soft_delete_erp_customer", {
        p_custno: customerNo
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The customer was not archived.");
      }
      return true;
    }

    let query = filterActiveRecord(client.from(config.table).update({ is_deleted: true }), config.table);
    for (const key of config.keys) query = query.eq(key, keys[key]);
    const result = throwIfError(await query.select(config.keys.join(",")));
    if (!Array.isArray(result.data) || !result.data.length) {
      throw new Error("The record was not marked inactive. It may no longer be active or your permissions may have changed.");
    }
    return true;
  }

  async function restoreRecord(client, moduleKey, organizationType, keys) {
    const config = actionConfigFor(moduleKey, organizationType);
    if (!config) throw new Error("This module does not support record restoration.");
    if (softDeleteUnavailable.has(config.table)) {
      throw new Error(`Restoring records is unavailable because ${config.table}.is_deleted is missing from the live schema.`);
    }
    const canRead = await hasModulePermission(client, config.permission, "read", true);
    const canUpdate = await hasModulePermission(client, config.permission, "update", true);
    const canDelete = await hasModulePermission(client, config.permission, "delete", true);
    if (moduleKey === "organization" && ["jobs", "departments"].includes(organizationType)) {
      if (!canRead || !canDelete) {
        throw new Error(`You need read and delete permission to restore ${organizationType} records.`);
      }
    } else if (moduleKey === "people") {
      if (!canRead || !canDelete) {
        throw new Error("You need read and delete permission to restore archived employees.");
      }
    } else if (moduleKey === "products") {
      if (!canRead || !canDelete) {
        throw new Error(`You need read and delete permission to restore ${moduleKey} records.`);
      }
    } else if (!canRead || !canUpdate || !canDelete) {
      throw new Error(`You need read, update, and delete permission to restore ${moduleKey} records.`);
    }
    if (!keys || config.keys.some((key) => keys[key] == null || keys[key] === "")) {
      throw new TypeError("The record key is incomplete.");
    }
    if (moduleKey === "people") {
      const result = throwIfError(await client.rpc("restore_erp_employee", {
        p_empno: String(keys.empno ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The employee was not restored.");
      }
      return true;
    }

    if (moduleKey === "organization" && organizationType === "jobs") {
      const result = throwIfError(await client.rpc("restore_erp_job", {
        p_jobcode: String(keys.jobcode ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The job was not restored.");
      }
      return true;
    }

    if (moduleKey === "organization" && organizationType === "departments") {
      const result = throwIfError(await client.rpc("restore_erp_department", {
        p_deptcode: String(keys.deptcode ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The department was not restored.");
      }
      return true;
    }

    if (moduleKey === "products") {
      const result = throwIfError(await client.rpc("restore_erp_product", {
        p_prodcode: String(keys.prodcode ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The product was not restored.");
      }
      return true;
    }

    if (moduleKey === "pricing") {
      const result = throwIfError(await client.rpc("restore_erp_price_history", {
        p_prodcode: String(keys.prodcode ?? "").trim(),
        p_effdate: String(keys.effdate ?? "").trim()
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The price history entry was not restored.");
      }
      return true;
    }

    if (moduleKey === "customers") {
      const customerNo = String(keys.custno ?? "").trim();
      const result = throwIfError(await client.rpc("restore_erp_customer", {
        p_custno: customerNo
      }));
      if (!result.data || typeof result.data !== "object") {
        throw new Error("The customer was not restored.");
      }
      return true;
    }

    let query = client.from(config.table).update({ is_deleted: false }).eq("is_deleted", true);
    for (const key of config.keys) query = query.eq(key, keys[key]);
    const result = throwIfError(await query.select(config.keys.join(",")));
    if (!Array.isArray(result.data) || !result.data.length) {
      throw new Error("The record was not restored. It may no longer be inactive or your permissions may have changed.");
    }
    return true;
  }

  async function deleteRecordPermanently(client, moduleKey, organizationType, keys, expectedStatus) {
    if (moduleKey !== "jobhistory") {
      throw new Error("Permanent deletion is only supported for job history records.");
    }
    const config = actionConfigFor(moduleKey, organizationType);
    if (!config) throw new Error("This module does not support permanent record deletion.");
    if (expectedStatus?.status !== "Inactive" || typeof expectedStatus.isDeleted !== "boolean") {
      throw new TypeError("Only inactive job history records can be permanently deleted.");
    }
    const canRead = await hasModulePermission(client, config.permission, "read", true);
    const canDelete = await hasModulePermission(client, config.permission, "delete", true);
    if (!canRead || !canDelete) {
      throw new Error(`You need read and delete permission to permanently delete ${moduleKey} records.`);
    }
    if (!keys || config.keys.some((key) => keys[key] == null || keys[key] === "")) {
      throw new TypeError("The record key is incomplete.");
    }
    let query = client.from(config.table).delete();
    if (expectedStatus.isDeleted) {
      if (softDeleteUnavailable.has(config.table)) {
        throw new Error(`Permanent deletion is unavailable because ${config.table}.is_deleted is missing from the live schema.`);
      }
      query = query.eq("is_deleted", true);
    } else if (!softDeleteUnavailable.has(config.table)) {
      query = query.or("is_deleted.is.null,is_deleted.eq.false");
    }
    for (const key of config.keys) query = query.eq(key, keys[key]);
    const result = throwIfError(await query.select(config.keys.join(",")));
    if (!Array.isArray(result.data) || !result.data.length) {
      throw new Error("The record was not deleted. It may no longer be inactive or your permissions may have changed.");
    }
    return true;
  }

  function searchPattern(value) {
    const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return `"%${escaped}%"`;
  }

  function applySearch(query, fields, value) {
    const search = value.trim();
    if (!search || !fields.length) return query;
    const pattern = searchPattern(search);
    return query.or(fields.map((field) => `${field}.ilike.${pattern}`).join(","));
  }

  function applyOrdering(query, sort, sortKey, ascending) {
    const fields = sort[sortKey] ?? sort[Object.keys(sort)[0]];
    for (const field of fields) {
      query = query.order(field, { ascending });
    }
    return query;
  }

  function applyFilters(query, moduleKey, activeFilters) {
    if (moduleKey === "people") {
      const separation = activeFilters.separation ?? [];
      if (separation.length === 1) {
        query = separation[0] === "none"
          ? query.is("sepdate", null)
          : query.not("sepdate", "is", null);
      }
      const departments = activeFilters.department ?? [];
      if (departments.length) query = query.in("jobhistory.deptcode", departments);
      const jobs = activeFilters.job ?? [];
      if (jobs.length) query = query.in("jobhistory.jobcode", jobs);
      return query;
    }

    const allowed = moduleKey === "customers" ? ["COD", "30D", "45D"] : ["pc", "ea", "mtr", "pkg", "ltr"];
    const field = moduleKey === "customers" ? "payterm" : "unit";
    const selected = activeFilters[field] ?? [];
    const values = selected.filter((value) => allowed.includes(value));
    if (values.length) query = query.in(field, values);
    return query;
  }

  async function loadPagedTable(client, spec, state, options = {}) {
    const { page = 1, search = "", activeFilters = {}, sortKey, ascending, dateFrom, dateTo, transactionNo, recordStatus = "active", parentValue } = state;
    const { table = spec.table, select = spec.select, columns = spec.columns, searchFields = spec.search, sort = spec.sort, dateField = spec.dateField, activeRelations = spec.activeRelations ?? [], actions = spec.actions, parentField = spec.parentField } = options;
    if (!Number.isInteger(page) || page < 1) {
      throw new TypeError("The page number must be a positive integer.");
    }
    if (typeof search !== "string" || search.length > 200) {
      throw new TypeError("The search query is invalid.");
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      throw new Error("The start date must be on or before the end date.");
    }
    if (!["active", "inactive", "all"].includes(recordStatus)) {
      throw new TypeError("The record status filter is invalid.");
    }
    const offset = (page - 1) * pageSize;
    const targets = [table, ...activeRelations];
    const result = throwIfError(await queryWithActiveFilters(targets, (unavailable) => {
      const selectedColumns = actions && !unavailable.has(table) ? `${select},is_deleted` : select;
      let query = client.from(table).select(selectedColumns, { count: "exact" });
      if (!unavailable.has(table) && recordStatus !== "all") {
        query = recordStatus === "inactive"
          ? query.eq("is_deleted", true)
          : query.or("is_deleted.is.null,is_deleted.eq.false");
      }
      for (const relation of activeRelations) {
        if (!unavailable.has(relation)) query = query.eq(`${relation}.is_deleted`, false);
      }
      if (parentField && parentValue != null) query = query.eq(parentField, parentValue);
      query = applySearch(query, searchFields, search);
      query = options.noFilters ? query : applyFilters(query, spec.permission, activeFilters);
      if (table === "payment" && transactionNo) query = query.eq("transno", transactionNo);
      if (dateField && dateFrom) query = query.gte(dateField, dateFrom);
      if (dateField && dateTo) query = query.lte(dateField, dateTo);
      query = applyOrdering(query, sort, sortKey ?? spec.defaultSort.key, ascending ?? spec.defaultSort.ascending);
      return query.range(offset, offset + pageSize - 1);
    }));
    if (recordStatus === "inactive" && result.missingSoftDeleteTables.includes(table)) {
      throw new Error(`Inactive records cannot be listed because ${table}.is_deleted is missing from the live schema.`);
    }
    if (!Array.isArray(result.data) || !Number.isInteger(result.count)) {
      throw new TypeError("The Supabase response did not include paginated records and an exact count.");
    }
    const rows = result.data.map((record) => columns.map((column) => {
      const value = column.value(record);
      return column.renderer ? value : displayValue(value);
    }));
    const access = await getActionAccess(client, actions);
    const softDeleteAvailable = !result.missingSoftDeleteTables.includes(actions?.table);
    const canManageInactive = Boolean(access?.canDelete
      && (actions?.table === "product" ? true : access?.canUpdate)
      && softDeleteAvailable);
    const actionConfig = actions ? {
      ...actions,
      parentField: parentField ?? actions.parentField,
      entityLabel: actions.entityLabel ?? entityLabelForTable(actions.table)
    } : null;
    return {
      columns,
      rows,
      actionRows: makeActionRows(result.data, columns, rows, actions),
      actionPermissions: access ? {
        canCreate: access.canCreate,
        canUpdate: access.canUpdate,
        hasDeletePermission: access.canDelete,
        canDelete: access.canDelete
          && (actions?.table === "product" ? true : access.canUpdate)
          && softDeleteAvailable,
        canRestore: canManageInactive,
        canManageInactive,
        softDeleteAvailable
      } : null,
      actionConfig,
      total: result.count,
      notice: combineNotices(softDeleteNotice(result.missingSoftDeleteTables), access?.notice)
    };
  }

  async function loadCurrentProductPrices(client, productCodes) {
    const records = [];
    let total = null;
    let offset = 0;
    let missingSoftDeleteTables = [];
    do {
      const result = throwIfError(await queryWithActiveFilters(["pricehist"], (unavailable) => {
        let query = client.from("pricehist").select("effdate,prodcode,unitprice", { count: "exact" });
        if (!unavailable.has("pricehist")) query = query.eq("is_deleted", false);
        return query
          .in("prodcode", productCodes)
          .lte("effdate", currentDateString())
          .order("effdate", { ascending: false, nullsFirst: false })
          .order("prodcode", { ascending: true })
          .range(offset, offset + pageSize - 1);
      }));
      if (!Array.isArray(result.data) || !Number.isInteger(result.count)) {
        throw new TypeError("The Supabase response did not include current product prices and an exact count.");
      }
      if (total === null) total = result.count;
      missingSoftDeleteTables = result.missingSoftDeleteTables;
      if (!result.data.length && records.length < total) {
        throw new Error("Product prices changed while they were being loaded. Please try again.");
      }
      records.push(...result.data);
      offset += result.data.length;
    } while (records.length < total);
    return { records, missingSoftDeleteTables };
  }

  async function loadProducts(client, state) {
    const spec = specifications.products;
    if (!await hasReadPermission(client, spec.permission)) {
      throw new Error("You do not have read permission for the Products module.");
    }
    const products = await loadPagedTable(client, spec, state);
    if (!await hasReadPermission(client, "pricing")) return products;

    const productCodes = [...new Set(products.actionRows.map((action) => action.keys.prodcode).filter(Boolean))];
    const priceHistory = productCodes.length
      ? await loadCurrentProductPrices(client, productCodes)
      : { records: [], missingSoftDeleteTables: [] };
    const currentPrices = currentPriceByProduct(priceHistory.records);
    const columns = [
      ...products.columns,
      { label: "Current price" },
      { label: "Stamp" }
    ];
    const rows = products.actionRows.map((action, index) => {
      const price = currentPrices.get(action.keys.prodcode);
      return [
        ...products.rows[index],
        reportCurrency(price?.cents ?? null),
        displayValue(price?.effdate)
      ];
    });
    const actionRows = products.actionRows.map((action) => {
      const price = currentPrices.get(action.keys.prodcode);
      return {
        ...action,
        details: [
          ...action.details,
          { label: "Current price", value: reportCurrency(price?.cents ?? null) },
          { label: "Price effective date", value: displayValue(price?.effdate) }
        ]
      };
    });
    return {
      ...products,
      columns,
      rows,
      actionRows,
      notice: combineNotices(products.notice, softDeleteNotice(priceHistory.missingSoftDeleteTables))
    };
  }

  async function loadPeople(client, state) {
    const spec = specifications.people;
    if (!["active", "inactive", "all"].includes(state.recordStatus ?? "active")) {
      throw new TypeError("The record status filter is invalid.");
    }
    if (state.dateFrom && state.dateTo && state.dateFrom > state.dateTo) {
      throw new Error("The start date must be on or before the end date.");
    }
    if (!await hasReadPermission(client, spec.permission)) {
      throw new Error("You do not have read permission for the People module.");
    }
    const includeJobHistory = await hasReadPermission(client, "jobhistory", true);
    const offset = (state.page - 1) * pageSize;
    const selectBase = includeJobHistory
      ? `${spec.select},jobhistory(effdate,jobcode,deptcode,change_type,previous_jobcode,previous_deptcode,previous_salary,new_salary,reason,job(jobdesc),department(deptname))`
      : spec.select;
    const targets = [spec.table, ...(includeJobHistory ? ["jobhistory"] : [])];
    const employeeResult = throwIfError(await queryWithActiveFilters(targets, (unavailable) => {
      const select = !unavailable.has(spec.table) ? `${selectBase},is_deleted` : selectBase;
      let employeesQuery = client.from(spec.table).select(select, { count: "exact" });
      const recordStatus = state.recordStatus ?? "active";
      if (!unavailable.has(spec.table) && recordStatus !== "all") {
        employeesQuery = employeesQuery.eq("is_deleted", recordStatus === "inactive");
      }
      employeesQuery = applySearch(employeesQuery, spec.search, state.search);
      employeesQuery = applyFilters(employeesQuery, "people", state.activeFilters);
      if (state.dateFrom) employeesQuery = employeesQuery.gte(spec.dateField, state.dateFrom);
      if (state.dateTo) employeesQuery = employeesQuery.lte(spec.dateField, state.dateTo);
      employeesQuery = applyOrdering(employeesQuery, spec.sort, state.sortKey ?? spec.defaultSort.key, state.ascending ?? spec.defaultSort.ascending);
      if (includeJobHistory) {
        if (!unavailable.has("jobhistory")) {
          employeesQuery = employeesQuery.eq("jobhistory.is_deleted", false);
        }
        employeesQuery = employeesQuery.order("effdate", {
          ascending: false,
          referencedTable: "jobhistory"
        });
      }
      return employeesQuery.range(offset, offset + pageSize - 1);
    }));
    if (state.recordStatus === "inactive" && employeeResult.missingSoftDeleteTables.includes(spec.table)) {
      throw new Error("Inactive employees cannot be listed because employee.is_deleted is missing from the live schema.");
    }
    if (!Array.isArray(employeeResult.data) || !Number.isInteger(employeeResult.count)) {
      throw new TypeError("The Supabase response did not include paginated employee records and an exact count.");
    }

    const actionAccess = await getActionAccess(client, spec.actions);
    const softDeleteAvailable = !employeeResult.missingSoftDeleteTables.includes(spec.table);
    const canManageInactive = Boolean(actionAccess.canDelete && actionAccess.canUpdate && softDeleteAvailable);
    const actionPermissions = {
      canCreate: actionAccess.canCreate,
      canUpdate: actionAccess.canUpdate,
      hasDeletePermission: actionAccess.canDelete,
      canDelete: actionAccess.canDelete && actionAccess.canUpdate && softDeleteAvailable,
      canRestore: canManageInactive,
      canManageInactive,
      softDeleteAvailable
    };
    const actionConfig = {
      ...spec.actions,
      entityLabel: entityLabelForTable(spec.actions.table)
    };
    if (includeJobHistory) {
      const columns = [
        ...spec.columns,
        { label: "Job history", renderer: "job-history" }
      ];
      const rows = employeeResult.data.map((employee) => {
        const history = Array.isArray(employee.jobhistory) && employee.jobhistory.length
          ? employee.jobhistory.map((assignment) => ({
              jobCode: assignment.jobcode,
              departmentCode: assignment.deptcode,
              position: assignment.job?.jobdesc ?? assignment.jobcode,
              department: assignment.department?.deptname ?? assignment.deptcode,
              effectiveDate: assignment.effdate,
              changeType: assignment.change_type,
              previousJobCode: assignment.previous_jobcode,
              previousDepartmentCode: assignment.previous_deptcode,
              previousSalary: includeJobHistory ? assignment.previous_salary : null,
              newSalary: includeJobHistory ? assignment.new_salary : null,
              reason: assignment.reason
            })).sort((left, right) => {
              if (!left.effectiveDate) return right.effectiveDate ? 1 : 0;
              if (!right.effectiveDate) return -1;
              return String(right.effectiveDate).localeCompare(String(left.effectiveDate));
            })
          : [];
        return [
          ...spec.columns.map((column) => displayValue(column.value(employee))),
          history
        ];
      });
      return {
        columns,
        rows,
        actionRows: makeActionRows(employeeResult.data, columns, rows, spec.actions),
        actionPermissions,
        actionConfig,
        total: employeeResult.count,
        notice: combineNotices(softDeleteNotice(employeeResult.missingSoftDeleteTables), actionAccess.notice)
      };
    }

    const rows = employeeResult.data.map((employee) => spec.columns.map((column) => displayValue(column.value(employee))));
    return {
      columns: spec.columns,
      rows,
      actionRows: makeActionRows(employeeResult.data, spec.columns, rows, spec.actions),
      actionPermissions,
      actionConfig,
      total: employeeResult.count,
      notice: combineNotices(
        "Job and department details require Job History read access.",
        actionAccess.notice,
        softDeleteNotice(employeeResult.missingSoftDeleteTables)
      )
    };
  }

  async function loadOrganization(client, state) {
    const kind = state.organizationType === "jobs" ? "jobs" : "departments";
    const permission = kind === "jobs" ? "jobs" : "departments";
    if (!await hasReadPermission(client, permission)) {
      throw new Error(`You do not have read permission for ${kind}.`);
    }
    const spec = kind === "jobs"
      ? {
          table: "job",
          select: "jobcode,jobdesc",
          search: ["jobcode", "jobdesc"],
          sort: { code: ["jobcode"], name: ["jobdesc"] },
          defaultSort: { key: "name", ascending: true },
          columns: [
            { label: "Job code", value: (row) => row.jobcode, sortKey: "code" },
            { label: "Job title", value: (row) => row.jobdesc, sortKey: "name" }
          ]
        }
      : {
          table: "department",
          select: "deptcode,deptname",
          search: ["deptcode", "deptname"],
          sort: { code: ["deptcode"], name: ["deptname"] },
          defaultSort: { key: "name", ascending: true },
          columns: [
            { label: "Department code", value: (row) => row.deptcode, sortKey: "code" },
            { label: "Department", value: (row) => row.deptname, sortKey: "name" }
          ]
        };
    return loadPagedTable(client, spec, state, {
      noFilters: true,
      actions: actionConfigFor("organization", kind)
    });
  }

  async function loadRelatedRecords(client, moduleKey, state) {
    const spec = relatedSpecifications[moduleKey];
    if (!spec) throw new Error("This related record list is not available.");
    if (state.parentValue == null || state.parentValue === "") {
      throw new TypeError("The related record list requires its parent key.");
    }
    if (!await hasReadPermission(client, spec.permission, true)) {
      throw new Error(`You do not have read permission for the ${moduleKey} records.`);
    }
    const result = await loadPagedTable(client, spec, state, {
      noFilters: true,
      parentField: spec.parentField,
      actions: spec.actions
    });
    if (moduleKey === "salesdetail") {
      const subtotalIndex = result.columns.findIndex((column) => column.label === "Subtotal");
      const transactionTotalCents = subtotalIndex >= 0
        ? result.rows.reduce((sum, row) => {
            const raw = String(row[subtotalIndex] ?? "").replace(/,/g, "");
            const cents = paymentAmountCents(raw);
            return cents == null ? sum : sum + cents;
          }, 0)
        : 0;
      return { ...result, transactionTotalCents };
    }
    return result;
  }

  const reportSources = [
    { permission: "customers", table: "customer", key: "custno", label: "Customers" },
    { permission: "products", table: "product", key: "prodcode", label: "Products" },
    { permission: "employees", table: "employee", key: "empno", label: "Employees" },
    { permission: "jobhistory", table: "jobhistory", key: "empno", label: "Job history entries" },
    { permission: "sales", table: "sales", key: "transno", label: "Sales transactions" },
    { permission: "salesdetail", table: "salesdetail", key: "transno", label: "Sales line items" },
    { permission: "payments", table: "payment", key: "orno", label: "Payments" },
    { permission: "pricing", table: "pricehist", key: "effdate", label: "Price history entries" },
    { permission: "departments", table: "department", key: "deptcode", label: "Departments" },
    { permission: "jobs", table: "job", key: "jobcode", label: "Job titles" }
  ];

  const reportDefinitions = [
    { id: "topCustomers", label: "Top Customers", permissionKey: "report_top_customers", permissions: ["customers", "sales", "salesdetail", "pricing"] },
    { id: "productMaster", label: "Product Master List", permissionKey: "report_product_master", permissions: ["products", "pricing"] },
    { id: "topProducts", label: "Top Products", permissionKey: "report_top_products", permissions: ["products", "sales", "salesdetail", "pricing"] },
    { id: "activeEmployees", label: "Active Employees", permissionKey: "report_active_employees", permissions: ["employees"] },
    { id: "allEmployees", label: "All Employees", permissionKey: "report_all_employees", permissions: ["employees"] },
    { id: "employeeJobHistory", label: "Employee Job History", permissionKey: "report_employee_job_history", permissions: ["employees", "jobhistory", "jobs", "departments"] },
    { id: "topSales", label: "Top Sales", permissionKey: "report_top_sales", permissions: ["sales", "salesdetail", "customers", "employees", "pricing"] },
    { id: "payments", label: "Payment Report", permissionKey: "report_payments", permissions: ["payments"] },
    { id: "sources", label: "Data Sources", permissionKey: "report_sources", permissions: [] }
  ];
  const reportTitles = {
    topCustomers: "Top Customers by Estimated Sales",
    productMaster: "Product Master List · Current Price",
    topProducts: "Top Products by Estimated Sales",
    activeEmployees: "Active Employees",
    allEmployees: "All Employees",
    employeeJobHistory: "Employee Job History",
    topSales: "Top Sales by Estimated Value",
    payments: "Payment Report",
    sources: "Data Source Summary"
  };
  const reportCurrencyFormat = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const reportBatchSize = 500;

  function reportCurrency(cents) {
    return cents == null ? "—" : reportCurrencyFormat.format(cents / 100);
  }

  async function loadAllReportRecords(client, config) {
    if (!await hasReadPermission(client, config.permission)) {
      throw new Error(`You do not have read permission for the ${config.permission} module.`);
    }

    const targets = [config.table, ...(config.activeRelations ?? [])];
    const records = [];
    const missingTables = new Set();
    let total = 0;
    do {
      const offset = records.length;
      const result = throwIfError(await queryWithActiveFilters(targets, (unavailable) => {
        const select = unavailable.has(config.table) ? config.select : `${config.select},is_deleted`;
        let query = client.from(config.table).select(select, { count: "exact" });
        if (!unavailable.has(config.table)) query = query.eq("is_deleted", false);
        for (const relation of config.activeRelations ?? []) {
          if (!unavailable.has(relation)) query = query.eq(`${relation}.is_deleted`, false);
        }
        for (const order of config.orderBy ?? []) {
          query = query.order(order.field, { ascending: order.ascending });
        }
        return query.range(offset, offset + reportBatchSize - 1);
      }));
      if (!Array.isArray(result.data) || !Number.isInteger(result.count)) {
        throw new TypeError(`The Supabase response did not include records and an exact count for ${config.table}.`);
      }
      result.missingSoftDeleteTables.forEach((table) => missingTables.add(table));
      records.push(...result.data);
      total = result.count;
      if (records.length < total && !result.data.length) {
        throw new Error(`The ${config.table} report query returned fewer records than its exact count.`);
      }
    } while (records.length < total);

    return { records, missingSoftDeleteTables: [...missingTables] };
  }

  function createReportResult(reportType, columns, rows, state, options = {}) {
    const search = state.search.trim().toLocaleLowerCase();
    let filtered = rows.filter((row) => row.some((value) =>
      String(value ?? "").toLocaleLowerCase().includes(search)
    ));
    const total = filtered.length;
    const offset = (state.page - 1) * pageSize;
    return {
      title: reportTitles[reportType],
      reportType,
      columns,
      rows: filtered.slice(offset, offset + pageSize),
      total,
      notice: options.notice ?? ""
    };
  }

  function priceHistoryByProduct(records) {
    const prices = new Map();
    records.forEach((record) => {
      if (!record.prodcode || !record.effdate) return;
      if (!prices.has(record.prodcode)) prices.set(record.prodcode, []);
      prices.get(record.prodcode).push(record);
    });
    for (const entries of prices.values()) {
      entries.sort((left, right) => String(right.effdate).localeCompare(String(left.effdate)));
    }
    return prices;
  }

  function priceAtDate(prices, productCode, saleDate) {
    if (!saleDate) return null;
    const entry = prices.get(productCode)?.find((item) => item.effdate <= saleDate);
    return entry ? paymentAmountCents(entry.unitprice) : null;
  }

  function reportQuantity(value) {
    if (value == null || value === "") return null;
    const quantity = Number(value);
    return Number.isFinite(quantity) && quantity >= 0 ? quantity : null;
  }

  function estimateSales(sales, details, prices) {
    const byTransaction = new Map();
    const byCustomer = new Map();
    const byProduct = new Map();
    sales.forEach((sale) => {
      if (!sale.transno) return;
      byTransaction.set(sale.transno, { sale, amountCents: 0, complete: true });
      if (sale.custno) {
        if (!byCustomer.has(sale.custno)) byCustomer.set(sale.custno, { amountCents: 0, transactions: 0, complete: true });
        byCustomer.get(sale.custno).transactions += 1;
      }
    });
    details.forEach((detail) => {
      const transaction = byTransaction.get(detail.transno);
      if (!transaction) return;
      const quantity = reportQuantity(detail.quantity);
      const unitPriceCents = priceAtDate(prices, detail.prodcode, transaction.sale.salesdate);
      const lineAmountCents = quantity === null || unitPriceCents === null
        ? null
        : Math.round(quantity * unitPriceCents);
      const transactionTotal = byTransaction.get(detail.transno);
      if (lineAmountCents === null) transactionTotal.complete = false;
      else transactionTotal.amountCents += lineAmountCents;
      const product = byProduct.get(detail.prodcode) ?? { amountCents: 0, quantity: 0, complete: true };
      if (lineAmountCents === null || quantity === null) product.complete = false;
      else {
        product.amountCents += lineAmountCents;
        product.quantity += quantity;
      }
      byProduct.set(detail.prodcode, product);
      if (transaction.sale.custno) {
        const customer = byCustomer.get(transaction.sale.custno);
        if (lineAmountCents === null) customer.complete = false;
        else customer.amountCents += lineAmountCents;
      }
    });
    return { byTransaction, byCustomer, byProduct };
  }

  async function getApplicableProductPrice(client, productCode, salesDate) {
    if (typeof productCode !== "string" || !productCode.trim()) {
      throw new TypeError("A product code is required.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(salesDate))) {
      throw new TypeError("A valid sales date is required.");
    }
    const result = throwIfError(await client.rpc("get_applicable_product_price", {
      p_prodcode: productCode.trim(),
      p_salesdate: salesDate
    }));
    const cents = paymentAmountCents(result.data);
    if (cents == null) throw new TypeError("The applicable product price was invalid.");
    return cents;
  }

  function currentDateString() {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  }

  function currentPriceByProduct(records) {
    const date = currentDateString();
    const latest = new Map();
    for (const record of records) {
      if (!record.prodcode || !record.effdate || record.effdate > date) continue;
      const previous = latest.get(record.prodcode);
      if (!previous || record.effdate > previous.effdate) latest.set(record.prodcode, record);
    }
    return new Map([...latest].map(([code, record]) => [
      code,
      { cents: paymentAmountCents(record.unitprice), effdate: record.effdate }
    ]));
  }

  async function loadReportData(client, reportType, state) {
    if (reportType === "sources") {
      const readable = new Map();
      for (const source of reportSources) {
        if (!readable.has(source.permission)) {
          readable.set(source.permission, await hasReadPermission(client, source.permission));
        }
      }
      const allowedSources = reportSources.filter((source) => readable.get(source.permission));
      const results = await Promise.all(allowedSources.map(async (source) => {
        const result = throwIfError(await queryWithActiveFilters([source.table], (unavailable) => {
          let query = client.from(source.table).select(source.key, { count: "exact" });
          if (!unavailable.has(source.table)) query = query.eq("is_deleted", false);
          return query.range(0, 0);
        }));
        if (!Number.isInteger(result.count)) {
          throw new TypeError(`The Supabase response did not include an exact count for ${source.label}.`);
        }
        return { label: source.label, count: result.count, missingSoftDeleteTables: result.missingSoftDeleteTables };
      }));
      const counts = results.map(({ label, count }) => ({ label, count }));
      const missingTables = [...new Set(results.flatMap((result) => result.missingSoftDeleteTables))];
      const search = state.search.trim().toLowerCase();
      const filtered = counts
        .filter((entry) => entry.label.toLowerCase().includes(search))
        .sort((left, right) => {
          const key = state.sortKey === "count" ? "count" : "label";
          const comparison = typeof left[key] === "number"
            ? left[key] - right[key]
            : left[key].localeCompare(right[key]);
          return state.ascending === false ? -comparison : comparison;
        });
      const offset = (state.page - 1) * pageSize;
      return {
        title: reportTitles.sources,
        reportType,
        columns: [
          { label: "Data source", sortKey: "label" },
          { label: "Records visible", sortKey: "count" }
        ],
        rows: filtered.slice(offset, offset + pageSize).map((entry) => [entry.label, numberFormat.format(entry.count)]),
        total: filtered.length,
        notice: combineNotices(
          allowedSources.length
            ? "Counts include only records visible under your current module permissions."
            : "No ERP module read permissions are assigned to this account.",
          softDeleteNotice(missingTables)
        )
      };
    }

    const orderedReports = async (permission, table, select, stateOptions = {}) => (
      loadAllReportRecords(client, {
        permission,
        table,
        select,
        ...stateOptions
      })
    );

    if (reportType === "topCustomers") {
      const [sales, customers, details, priceHistory] = await Promise.all([
        orderedReports("sales", "sales", "transno,salesdate,custno", {
          orderBy: [{ field: "salesdate", ascending: false }, { field: "transno", ascending: true }]
        }),
        orderedReports("customers", "customer", "custno,custname"),
        orderedReports("sales", "salesdetail", "transno,prodcode,quantity"),
        orderedReports("pricing", "pricehist", "effdate,prodcode,unitprice", {
          orderBy: [{ field: "effdate", ascending: false }, { field: "prodcode", ascending: true }]
        })
      ]);
      const estimate = estimateSales(sales.records, details.records, priceHistoryByProduct(priceHistory.records));
      const customerNames = new Map(customers.records.map((customer) => [customer.custno, customer.custname]));
      const rows = [...estimate.byCustomer.entries()]
        .filter(([, value]) => value.complete)
        .sort((left, right) => right[1].amountCents - left[1].amountCents || left[0].localeCompare(right[0]))
        .map(([code, value], index) => [
          String(index + 1),
          code,
          customerNames.get(code) || code,
          reportCurrency(value.amountCents)
        ]);
      return createReportResult(reportType, [
        { label: "Rank" },
        { label: "Customer #" },
        { label: "Customer name" },
        { label: "Estimated sales" }
      ], rows, state, {
        notice: softDeleteNotice([
          ...sales.missingSoftDeleteTables,
          ...customers.missingSoftDeleteTables,
          ...details.missingSoftDeleteTables,
          ...priceHistory.missingSoftDeleteTables
        ])
      });
    }

    if (reportType === "productMaster") {
      const [products, priceHistory] = await Promise.all([
        orderedReports("products", "product", "prodcode,description,unit", {
          orderBy: [{ field: "description", ascending: true }, { field: "prodcode", ascending: true }]
        }),
        orderedReports("pricing", "pricehist", "effdate,prodcode,unitprice", {
          orderBy: [{ field: "effdate", ascending: false }, { field: "prodcode", ascending: true }]
        })
      ]);
      const prices = currentPriceByProduct(priceHistory.records);
      const rows = products.records.map((product) => [
        product.prodcode,
        product.description,
        product.unit,
        reportCurrency(prices.get(product.prodcode)?.cents ?? null)
      ]);
      return createReportResult(reportType, [
        { label: "Product code" },
        { label: "Description" },
        { label: "Unit" },
        { label: "Current price" }
      ], rows, state, {
        notice: softDeleteNotice([...products.missingSoftDeleteTables, ...priceHistory.missingSoftDeleteTables])
      });
    }

    if (reportType === "topProducts") {
      const [sales, details, products, priceHistory] = await Promise.all([
        orderedReports("sales", "sales", "transno,salesdate", {
          orderBy: [{ field: "salesdate", ascending: false }, { field: "transno", ascending: true }]
        }),
        orderedReports("sales", "salesdetail", "transno,prodcode,quantity"),
        orderedReports("products", "product", "prodcode,description"),
        orderedReports("pricing", "pricehist", "effdate,prodcode,unitprice", {
          orderBy: [{ field: "effdate", ascending: false }, { field: "prodcode", ascending: true }]
        })
      ]);
      const estimate = estimateSales(sales.records, details.records, priceHistoryByProduct(priceHistory.records));
      const productNames = new Map(products.records.map((product) => [product.prodcode, product.description]));
      const rows = [...estimate.byProduct.entries()]
        .filter(([, value]) => value.complete)
        .sort((left, right) => right[1].amountCents - left[1].amountCents || left[0].localeCompare(right[0]))
        .map(([code, value], index) => [
          String(index + 1),
          code,
          productNames.get(code) || code,
          numberFormat.format(value.quantity),
          reportCurrency(value.amountCents)
        ]);
      return createReportResult(reportType, [
        { label: "Rank" },
        { label: "Product code" },
        { label: "Description" },
        { label: "Quantity sold" },
        { label: "Estimated sales" }
      ], rows, state, {
        notice: softDeleteNotice([
          ...sales.missingSoftDeleteTables,
          ...details.missingSoftDeleteTables,
          ...products.missingSoftDeleteTables,
          ...priceHistory.missingSoftDeleteTables
        ])
      });
    }

    if (reportType === "activeEmployees" || reportType === "allEmployees") {
      const employees = await orderedReports("employees", "employee", "empno,firstname,lastname,hiredate,sepdate", {
        orderBy: [{ field: "lastname", ascending: true }, { field: "firstname", ascending: true }, { field: "empno", ascending: true }]
      });
      const activeOnly = reportType === "activeEmployees";
      const rows = employees.records
        .filter((employee) => !activeOnly || employee.sepdate == null)
        .map((employee) => activeOnly
          ? [
              employee.empno,
              [employee.firstname, employee.lastname].filter(Boolean).join(" "),
              employee.hiredate
            ]
          : [
              employee.empno,
              [employee.firstname, employee.lastname].filter(Boolean).join(" "),
              employee.hiredate,
              employee.sepdate ?? "—",
              employee.sepdate == null ? "Active" : "Separated"
            ]);
      return createReportResult(reportType, activeOnly
        ? [{ label: "Employee #" }, { label: "Employee name" }, { label: "Hire date" }]
        : [{ label: "Employee #" }, { label: "Employee name" }, { label: "Hire date" }, { label: "Separation date" }, { label: "Status" }],
      rows, state, {
        notice: softDeleteNotice(employees.missingSoftDeleteTables)
      });
    }

    if (reportType === "employeeJobHistory") {
      const history = await       orderedReports("jobhistory", "jobhistory",
        "empno,jobcode,effdate,deptcode,employee(firstname,lastname),job(jobdesc),department(deptname)", {
          activeRelations: ["employee", "job", "department"],
          orderBy: [{ field: "effdate", ascending: false }, { field: "empno", ascending: true }]
        });
      const rows = history.records.map((entry) => [
        entry.effdate,
        entry.empno,
        [entry.employee?.firstname, entry.employee?.lastname].filter(Boolean).join(" ") || entry.empno,
        entry.job?.jobdesc ? `${entry.jobcode} — ${entry.job.jobdesc}` : entry.jobcode,
        entry.department?.deptname ? `${entry.deptcode} — ${entry.department.deptname}` : entry.deptcode ?? "—"
      ]);
      return createReportResult(reportType, [
        { label: "Effective date" },
        { label: "Employee #" },
        { label: "Employee name" },
        { label: "Job" },
        { label: "Department" }
      ], rows, state, {
        notice: softDeleteNotice(history.missingSoftDeleteTables)
      });
    }

    if (reportType === "topSales") {
      const [sales, details, customers, employees, priceHistory] = await Promise.all([
        orderedReports("sales", "sales", "transno,salesdate,custno,empno", {
          orderBy: [{ field: "salesdate", ascending: false }, { field: "transno", ascending: true }]
        }),
        orderedReports("sales", "salesdetail", "transno,prodcode,quantity"),
        orderedReports("customers", "customer", "custno,custname"),
        orderedReports("employees", "employee", "empno,firstname,lastname"),
        orderedReports("pricing", "pricehist", "effdate,prodcode,unitprice", {
          orderBy: [{ field: "effdate", ascending: false }, { field: "prodcode", ascending: true }]
        })
      ]);
      const estimate = estimateSales(sales.records, details.records, priceHistoryByProduct(priceHistory.records));
      const customerNames = new Map(customers.records.map((customer) => [customer.custno, customer.custname]));
      const employeeNames = new Map(employees.records.map((employee) => [
        employee.empno,
        [employee.firstname, employee.lastname].filter(Boolean).join(" ")
      ]));
      const rows = [...estimate.byTransaction.values()]
        .filter(({ complete }) => complete)
        .sort((left, right) => right.amountCents - left.amountCents || String(left.sale.transno).localeCompare(String(right.sale.transno)))
        .map(({ sale, amountCents }, index) => [
          String(index + 1),
          sale.transno,
          sale.salesdate,
          customerNames.get(sale.custno) || sale.custno || "—",
          employeeNames.get(sale.empno) || sale.empno || "—",
          reportCurrency(amountCents)
        ]);
      return createReportResult(reportType, [
        { label: "Rank" },
        { label: "Transaction #" },
        { label: "Sale date" },
        { label: "Customer" },
        { label: "Employee" },
        { label: "Estimated sale value" }
      ], rows, state, {
        notice: softDeleteNotice([
          ...sales.missingSoftDeleteTables,
          ...details.missingSoftDeleteTables,
          ...customers.missingSoftDeleteTables,
          ...employees.missingSoftDeleteTables,
          ...priceHistory.missingSoftDeleteTables
        ])
      });
    }

    if (reportType === "payments") {
      const payments = await orderedReports("payments", "payment", "orno,paydate,amount,transno", {
        orderBy: [{ field: "paydate", ascending: false }, { field: "orno", ascending: false }]
      });
      const rows = payments.records.map((payment) => [
        payment.orno,
        payment.paydate,
        payment.transno,
        payment.amount == null ? "—" : reportCurrency(paymentAmountCents(payment.amount))
      ]);
      return createReportResult(reportType, [
        { label: "Receipt #" },
        { label: "Payment date" },
        { label: "Sales transaction" },
        { label: "Amount" }
      ], rows, state, {
        notice: softDeleteNotice(payments.missingSoftDeleteTables)
      });
    }

    throw new TypeError("The selected report is not available.");
  }

  async function loadReports(client, state) {
    if (!await hasReadPermission(client, "reports")) {
      throw new Error("You do not have read permission for Reports.");
    }
    const readable = new Map();
    for (const source of reportSources) {
      if (!readable.has(source.permission)) {
        readable.set(source.permission, await hasReadPermission(client, source.permission));
      }
    }
    for (const permission of new Set(reportDefinitions.flatMap((report) => [
      report.permissionKey,
      ...report.permissions
    ]))) {
      if (!readable.has(permission)) readable.set(permission, await hasReadPermission(client, permission));
    }
    const availableReports = reportDefinitions.filter((report) =>
      readable.get(report.permissionKey)
      && report.permissions.every((permission) => readable.get(permission))
    );
    const requestedReport = state.reportType ?? "topCustomers";
    if (!reportDefinitions.some((report) => report.id === requestedReport)) {
      throw new TypeError("The selected report is not available.");
    }
    const selectedReport = availableReports.find((report) => report.id === requestedReport)
      ?? availableReports[0];
    if (!selectedReport) {
      throw new Error("No reports are assigned to this account with the required source access.");
    }
    const result = await loadReportData(client, selectedReport.id, state);
    return {
      ...result,
      reportTabs: availableReports.map(({ id, label }) => ({ id, label }))
    };
  }

  async function loadRecentSales(client, search = "") {
    const result = await load(client, "sales", {
      page: 1,
      search,
      activeFilters: {},
      sortKey: "date",
      ascending: false
    });
    return {
      rows: result.rows.slice(0, 4).map(([transaction, date, customer]) => [transaction, customer, date]),
      total: result.total,
      notice: result.notice
    };
  }

  async function loadTransactionPayments(client, transactionNo) {
    if (typeof transactionNo !== "string" || !transactionNo.trim()) {
      throw new TypeError("A valid transaction number is required to load payments.");
    }
    if (!await hasReadPermission(client, "sales")) {
      throw new Error("You do not have read permission for the sales module.");
    }
    if (!await hasReadPermission(client, "payments")) {
      throw new Error("You do not have read permission for the payments module.");
    }

    const rows = [];
    let total = null;
    let missingSoftDeleteTables = [];
    let offset = 0;
    do {
      const result = throwIfError(await queryWithActiveFilters(["payment"], (unavailable) => {
        let query = client.from("payment").select("orno,paydate,amount,transno", { count: "exact" });
        if (!unavailable.has("payment")) query = query.eq("is_deleted", false);
        return query
          .eq("transno", transactionNo)
          .order("paydate", { ascending: false, nullsFirst: false })
          .order("orno", { ascending: false })
          .range(offset, offset + pageSize - 1);
      }));
      if (!Array.isArray(result.data) || !Number.isInteger(result.count)) {
        throw new TypeError("The Supabase response did not include payment records and an exact count.");
      }
      if (total === null) total = result.count;
      missingSoftDeleteTables = result.missingSoftDeleteTables;
      if (!result.data.length && rows.length < total) {
        throw new Error("Payment history changed while it was being loaded. Please try again.");
      }
      for (const payment of result.data) {
        if (payment.transno !== transactionNo) {
          throw new Error("The payment query returned a record for a different transaction.");
        }
        rows.push(payment);
      }
      offset += result.data.length;
    } while (rows.length < total);

    return {
      rows,
      total: rows.length,
      notice: softDeleteNotice(missingSoftDeleteTables)
    };
  }

  async function load(client, moduleKey, state) {
    if (moduleKey === "reports") return loadReports(client, state);
    if (moduleKey === "people") return loadPeople(client, state);
    if (moduleKey === "products") return loadProducts(client, state);
    if (moduleKey === "organization") return loadOrganization(client, state);
    if (relatedSpecifications[moduleKey]) return loadRelatedRecords(client, moduleKey, state);
    const spec = specifications[moduleKey];
    if (!spec) throw new Error("This dashboard module is not available.");
    if (!await hasReadPermission(client, spec.permission)) {
      throw new Error(`You do not have read permission for the ${moduleKey} module.`);
    }
    return loadPagedTable(client, spec, state);
  }

  window.HopeDashboardModules = Object.freeze({
    currentPriceByProduct,
    getApplicableProductPrice,
    descriptions: Object.freeze(descriptions),
    filters: Object.freeze(filters),
    getAccessibleModules,
    hasReadPermission,
    loadTransactionPayments,
    markRecordInactive,
    createRecord,
    deleteRecordPermanently,
    load,
    loadRecentSales,
    pageSize,
    restoreRecord,
    summarizePaymentAmounts,
    writeRecord
  });
})();
