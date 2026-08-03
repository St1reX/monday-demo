const runDatabaseMigrations = require('./migrations');

function createTable(db, name, sql) {
    db.run(sql, (err) => {
        if (err) console.error(`Error creating ${name} table:`, err.message);
    });
}

function setupDatabaseSchema({ db, bcrypt }) {
    if (db.isPrismaAdapter) {
        return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
        db.serialize(() => {
            createTable(
                db,
                'orders',
                `
                CREATE TABLE IF NOT EXISTS orders (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tab TEXT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'history',
                `
                CREATE TABLE IF NOT EXISTS history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tab TEXT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'summary',
                `
                CREATE TABLE IF NOT EXISTS summary (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tab TEXT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'dates',
                `
                CREATE TABLE IF NOT EXISTS dates (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tab TEXT,
                    dateFrom TEXT,
                    dateTo TEXT
                )
                `,
            );

            createTable(
                db,
                'fileInfo',
                `
                CREATE TABLE IF NOT EXISTS fileInfo (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tab TEXT,
                    fileName TEXT
                )
                `,
            );

            createTable(
                db,
                'pallets',
                `
                CREATE TABLE IF NOT EXISTS pallets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tab TEXT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'cutting_pallets',
                `
                CREATE TABLE IF NOT EXISTS cutting_pallets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tab TEXT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'rolls',
                `
                CREATE TABLE IF NOT EXISTS rolls (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'laser_history',
                `
                CREATE TABLE IF NOT EXISTS laser_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    order_id TEXT,
                    laser_type TEXT,
                    source_table TEXT,
                    source_tab TEXT,
                    department TEXT,
                    order_data TEXT,
                    cut_date TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
                `,
            );

            createTable(
                db,
                'orders_list',
                `
                CREATE TABLE IF NOT EXISTS orders_list (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'archive_orders',
                `
                CREATE TABLE IF NOT EXISTS archive_orders (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'braki_archive_orders',
                `
                CREATE TABLE IF NOT EXISTS braki_archive_orders (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'braki_shortages_progi',
                `
                CREATE TABLE IF NOT EXISTS braki_shortages_progi (
                    id INTEGER PRIMARY KEY,
                    skuCode TEXT NOT NULL,
                    model TEXT NOT NULL,
                    quantity INTEGER NOT NULL,
                    reason TEXT,
                    source TEXT,
                    orderId TEXT,
                    timestamp TEXT,
                    status TEXT DEFAULT 'active'
                )
                `,
            );

            createTable(
                db,
                'braki_shortages',
                `
                CREATE TABLE IF NOT EXISTS braki_shortages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    department TEXT,
                    shortageId TEXT UNIQUE,
                    skuCode TEXT NOT NULL,
                    model TEXT NOT NULL,
                    quantity INTEGER NOT NULL,
                    reason TEXT,
                    source TEXT,
                    orderId TEXT,
                    timestamp TEXT,
                    status TEXT DEFAULT 'active'
                )
                `,
            );

            createTable(
                db,
                'app_users',
                `
                CREATE TABLE IF NOT EXISTS app_users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    department TEXT,
                    avatar TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
                `,
            );

            createTable(
                db,
                'app_user_settings',
                `
                CREATE TABLE IF NOT EXISTS app_user_settings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    setting_key TEXT NOT NULL,
                    setting_value TEXT,
                    UNIQUE(user_id, setting_key),
                    FOREIGN KEY(user_id) REFERENCES app_users(id)
                )
                `,
            );

            createTable(
                db,
                'remember_me_tokens',
                `
                CREATE TABLE IF NOT EXISTS remember_me_tokens (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    token TEXT UNIQUE NOT NULL,
                    device_info TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    expires_at DATETIME,
                    FOREIGN KEY(user_id) REFERENCES app_users(id)
                )
                `,
            );

            createTable(
                db,
                'announcements',
                `
                CREATE TABLE IF NOT EXISTS announcements (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    content TEXT NOT NULL,
                    target TEXT DEFAULT 'all',
                    created_by INTEGER,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(created_by) REFERENCES app_users(id)
                )
                `,
            );

            createTable(
                db,
                'announcement_reads',
                `
                CREATE TABLE IF NOT EXISTS announcement_reads (
                    announcement_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL,
                    read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY(announcement_id, user_id),
                    FOREIGN KEY(announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
                    FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE
                )
                `,
            );

            createTable(
                db,
                'announcement_comments',
                `
                CREATE TABLE IF NOT EXISTS announcement_comments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    announcement_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL,
                    parent_comment_id INTEGER,
                    comment TEXT NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
                    FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE,
                    FOREIGN KEY(parent_comment_id) REFERENCES announcement_comments(id) ON DELETE CASCADE
                )
                `,
            );

            createTable(
                db,
                'announcement_reactions',
                `
                CREATE TABLE IF NOT EXISTS announcement_reactions (
                    announcement_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL,
                    reaction TEXT NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY(announcement_id, user_id),
                    FOREIGN KEY(announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
                    FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE
                )
                `,
            );

            createTable(
                db,
                'accounting',
                `
                CREATE TABLE IF NOT EXISTS accounting (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    date TEXT,
                    type TEXT,
                    amount REAL,
                    from_who TEXT,
                    for_what TEXT,
                    document TEXT,
                    created_at TEXT
                )
                `,
            );

            createTable(
                db,
                'tasks',
                `
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    data TEXT
                )
                `,
            );

            createTable(
                db,
                'order_notifications',
                `
                CREATE TABLE IF NOT EXISTS order_notifications (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    department TEXT NOT NULL,
                    order_id TEXT NOT NULL,
                    order_type TEXT NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(department, order_id, order_type)
                )
                `,
            );

            createTable(
                db,
                'departments',
                `
                CREATE TABLE IF NOT EXISTS departments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    slug TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    active INTEGER DEFAULT 1,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
                `,
            );

            createTable(
                db,
                'print_clients',
                `
                CREATE TABLE IF NOT EXISTS print_clients (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    department_id INTEGER NOT NULL,
                    name TEXT NOT NULL,
                    api_key TEXT UNIQUE NOT NULL,
                    active INTEGER DEFAULT 1,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(department_id) REFERENCES departments(id)
                )
                `,
            );

            createTable(
                db,
                'print_jobs',
                `
                CREATE TABLE IF NOT EXISTS print_jobs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    department_id INTEGER NOT NULL,
                    print_client_id INTEGER,
                    claimed_by_client_id INTEGER,
                    sku_code TEXT NOT NULL,
                    product_name TEXT,
                    quantity INTEGER NOT NULL,
                    is_color INTEGER DEFAULT 0,
                    print_size TEXT DEFAULT 'medium',
                    status TEXT NOT NULL DEFAULT 'pending',
                    payload_json TEXT,
                    claimed_at DATETIME,
                    completed_at DATETIME,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(department_id) REFERENCES departments(id),
                    FOREIGN KEY(print_client_id) REFERENCES print_clients(id),
                    FOREIGN KEY(claimed_by_client_id) REFERENCES print_clients(id)
                )
                `,
            );

            createTable(
                db,
                'projects_categories',
                `
                CREATE TABLE IF NOT EXISTS projects_categories (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    icon TEXT DEFAULT 'folder',
                    user_id INTEGER,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE
                )
                `,
            );

            createTable(
                db,
                'projects_tasks',
                `
                CREATE TABLE IF NOT EXISTS projects_tasks (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    description TEXT,
                    category_id TEXT,
                    status TEXT DEFAULT 'todo',
                    priority TEXT DEFAULT 'medium',
                    is_ticket INTEGER DEFAULT 0,
                    created_by INTEGER NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(created_by) REFERENCES app_users(id) ON DELETE CASCADE,
                    FOREIGN KEY(category_id) REFERENCES projects_categories(id) ON DELETE SET NULL
                )
                `,
            );

            createTable(
                db,
                'projects_assignees',
                `
                CREATE TABLE IF NOT EXISTS projects_assignees (
                    task_id TEXT NOT NULL,
                    user_id INTEGER NOT NULL,
                    assigned_by INTEGER,
                    assigned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY(task_id, user_id),
                    FOREIGN KEY(task_id) REFERENCES projects_tasks(id) ON DELETE CASCADE,
                    FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE,
                    FOREIGN KEY(assigned_by) REFERENCES app_users(id) ON DELETE SET NULL
                )
                `,
            );

            createTable(
                db,
                'projects_comments',
                `
                CREATE TABLE IF NOT EXISTS projects_comments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id TEXT NOT NULL,
                    user_id INTEGER NOT NULL,
                    comment TEXT NOT NULL,
                    image TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(task_id) REFERENCES projects_tasks(id) ON DELETE CASCADE,
                    FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE
                )
                `,
            );

            createTable(
                db,
                'projects_activity_log',
                `
                CREATE TABLE IF NOT EXISTS projects_activity_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id TEXT NOT NULL,
                    user_id INTEGER NOT NULL,
                    action TEXT NOT NULL,
                    details TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(task_id) REFERENCES projects_tasks(id) ON DELETE CASCADE,
                    FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE
                )
                `,
            );

            createTable(
                db,
                'projects_task_reads',
                `
                CREATE TABLE IF NOT EXISTS projects_task_reads (
                    task_id TEXT NOT NULL,
                    user_id INTEGER NOT NULL,
                    last_read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY(task_id, user_id),
                    FOREIGN KEY(task_id) REFERENCES projects_tasks(id) ON DELETE CASCADE,
                    FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE
                )
                `,
            );
        });

        db.wait((error) => {
            if (error) return reject(error);

            runDatabaseMigrations({ db, bcrypt }).then(resolve).catch(reject);
        });
    });
}

module.exports = setupDatabaseSchema;
