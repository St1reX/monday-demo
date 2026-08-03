CREATE TABLE "app_modules" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_modules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_department_access" (
    "user_id" INTEGER NOT NULL,
    "department_id" INTEGER NOT NULL,
    "access_level" TEXT NOT NULL DEFAULT 'read',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_department_access_pkey" PRIMARY KEY ("user_id", "department_id")
);

CREATE TABLE "user_module_access" (
    "user_id" INTEGER NOT NULL,
    "module_id" INTEGER NOT NULL,
    "department_id" INTEGER,
    "scope_key" TEXT NOT NULL DEFAULT 'global',
    "access_level" TEXT NOT NULL DEFAULT 'read',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_module_access_pkey" PRIMARY KEY ("user_id", "module_id", "scope_key")
);

CREATE UNIQUE INDEX "app_modules_slug_key" ON "app_modules"("slug");
CREATE INDEX "user_department_access_department_id_idx" ON "user_department_access"("department_id");
CREATE INDEX "user_module_access_module_id_idx" ON "user_module_access"("module_id");
CREATE INDEX "user_module_access_department_id_idx" ON "user_module_access"("department_id");

ALTER TABLE "user_department_access"
    ADD CONSTRAINT "user_department_access_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_department_access"
    ADD CONSTRAINT "user_department_access_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_module_access"
    ADD CONSTRAINT "user_module_access_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_module_access"
    ADD CONSTRAINT "user_module_access_module_id_fkey"
    FOREIGN KEY ("module_id") REFERENCES "app_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_module_access"
    ADD CONSTRAINT "user_module_access_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
