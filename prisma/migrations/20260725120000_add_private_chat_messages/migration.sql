CREATE TABLE "chat_private_messages" (
    "id" SERIAL NOT NULL,
    "sender_user_id" INTEGER NOT NULL,
    "recipient_user_id" INTEGER NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "attachments" JSONB,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_private_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_private_message_reads" (
    "message_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "read_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_private_message_reads_pkey" PRIMARY KEY ("message_id", "user_id")
);

CREATE INDEX "chat_private_messages_sender_user_id_recipient_user_id_created_at_idx"
    ON "chat_private_messages"("sender_user_id", "recipient_user_id", "created_at");

CREATE INDEX "chat_private_messages_recipient_user_id_sender_user_id_created_at_idx"
    ON "chat_private_messages"("recipient_user_id", "sender_user_id", "created_at");

CREATE INDEX "chat_private_message_reads_user_id_read_at_idx"
    ON "chat_private_message_reads"("user_id", "read_at");

ALTER TABLE "chat_private_messages"
    ADD CONSTRAINT "chat_private_messages_sender_user_id_fkey"
    FOREIGN KEY ("sender_user_id") REFERENCES "app_users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_private_messages"
    ADD CONSTRAINT "chat_private_messages_recipient_user_id_fkey"
    FOREIGN KEY ("recipient_user_id") REFERENCES "app_users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_private_message_reads"
    ADD CONSTRAINT "chat_private_message_reads_message_id_fkey"
    FOREIGN KEY ("message_id") REFERENCES "chat_private_messages"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_private_message_reads"
    ADD CONSTRAINT "chat_private_message_reads_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "app_users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
