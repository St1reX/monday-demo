CREATE TABLE "chat_groups" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_groups_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_group_members" (
    "group_id" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_group_members_pkey" PRIMARY KEY ("group_id","user_id")
);

CREATE TABLE "chat_group_messages" (
    "id" SERIAL NOT NULL,
    "group_id" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "attachments" JSONB,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_group_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_group_message_reads" (
    "message_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "read_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_group_message_reads_pkey" PRIMARY KEY ("message_id","user_id")
);

CREATE INDEX "chat_groups_created_by_id_idx" ON "chat_groups"("created_by_id");
CREATE INDEX "chat_group_members_user_id_idx" ON "chat_group_members"("user_id");
CREATE INDEX "chat_group_messages_group_id_created_at_idx" ON "chat_group_messages"("group_id", "created_at");
CREATE INDEX "chat_group_messages_user_id_created_at_idx" ON "chat_group_messages"("user_id", "created_at");
CREATE INDEX "chat_group_message_reads_user_id_read_at_idx" ON "chat_group_message_reads"("user_id", "read_at");

ALTER TABLE "chat_groups" ADD CONSTRAINT "chat_groups_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "app_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "chat_group_members" ADD CONSTRAINT "chat_group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "chat_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_group_members" ADD CONSTRAINT "chat_group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_group_messages" ADD CONSTRAINT "chat_group_messages_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "chat_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_group_messages" ADD CONSTRAINT "chat_group_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_group_message_reads" ADD CONSTRAINT "chat_group_message_reads_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "chat_group_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_group_message_reads" ADD CONSTRAINT "chat_group_message_reads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
