CREATE TABLE "chat_order_messages" (
    "id" SERIAL NOT NULL,
    "order_id" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "attachments" JSONB,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "deleted_by_id" INTEGER,

    CONSTRAINT "chat_order_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_order_message_reads" (
    "message_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "read_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_order_message_reads_pkey" PRIMARY KEY ("message_id", "user_id")
);

CREATE INDEX "chat_order_messages_order_id_created_at_idx"
    ON "chat_order_messages"("order_id", "created_at");

CREATE INDEX "chat_order_messages_user_id_created_at_idx"
    ON "chat_order_messages"("user_id", "created_at");

CREATE INDEX "chat_order_messages_deleted_by_id_idx"
    ON "chat_order_messages"("deleted_by_id");

CREATE INDEX "chat_order_message_reads_user_id_read_at_idx"
    ON "chat_order_message_reads"("user_id", "read_at");

ALTER TABLE "chat_order_messages"
    ADD CONSTRAINT "chat_order_messages_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "app_users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_order_messages"
    ADD CONSTRAINT "chat_order_messages_deleted_by_id_fkey"
    FOREIGN KEY ("deleted_by_id") REFERENCES "app_users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "chat_order_message_reads"
    ADD CONSTRAINT "chat_order_message_reads_message_id_fkey"
    FOREIGN KEY ("message_id") REFERENCES "chat_order_messages"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_order_message_reads"
    ADD CONSTRAINT "chat_order_message_reads_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "app_users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
