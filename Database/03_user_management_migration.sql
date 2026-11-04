-- User Management Migration
-- Step 1: Create Role Catalogue

CREATE TABLE role_catalogue (
    role_id SERIAL PRIMARY KEY,
    role_name VARCHAR(50) NOT NULL UNIQUE,
    description VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default roles

INSERT INTO role_catalogue (role_name, description)
VALUES
('Admin', 'Manages the application'),
('Staff', 'Handles daily operations'),
('Student', 'Regular application user');

-- =====================================
-- Step 2: Create Module Catalogue
-- =====================================

CREATE TABLE module_catalogue (
    module_id SERIAL PRIMARY KEY,
    module_name VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default modules

INSERT INTO module_catalogue (module_name, description)
VALUES
('Dashboard', 'Main application dashboard'),
('User Management', 'Manage application users'),
('Reports', 'View application reports'),
('Settings', 'Manage application settings');

-- =====================================
-- Step 3: Create Rights Catalogue
-- =====================================

CREATE TABLE rights_catalogue (
    right_id SERIAL PRIMARY KEY,
    right_name VARCHAR(50) NOT NULL UNIQUE,
    description VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default rights

INSERT INTO rights_catalogue (right_name, description)
VALUES
('View', 'Allows users to view records'),
('Add', 'Allows users to add records'),
('Edit', 'Allows users to edit records'),
('Delete', 'Allows users to delete records');

-- =====================================
-- Step 4: Create Role Rights
-- =====================================

CREATE TABLE role_rights (
    role_right_id SERIAL PRIMARY KEY,
    role_id INT NOT NULL,
    module_id INT NOT NULL,
    right_id INT NOT NULL,

    FOREIGN KEY (role_id)
        REFERENCES role_catalogue(role_id),

    FOREIGN KEY (module_id)
        REFERENCES module_catalogue(module_id),

    FOREIGN KEY (right_id)
        REFERENCES rights_catalogue(right_id),

    UNIQUE (role_id, module_id, right_id)
);

-- =====================================
-- Step 6: Create User Permissions Table
-- =====================================

CREATE TABLE user_permissions (
    permission_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL,
    module_id INT NOT NULL,
    right_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMP,

    FOREIGN KEY (user_id)
        REFERENCES app_user(user_id),

    FOREIGN KEY (module_id)
        REFERENCES module_catalogue(module_id),

    FOREIGN KEY (right_id)
        REFERENCES rights_catalogue(right_id)

   CHECK (
    (is_deleted = FALSE AND deleted_at IS NULL)
    OR
    (is_deleted = TRUE AND deleted_at IS NOT NULL)
   )
);

