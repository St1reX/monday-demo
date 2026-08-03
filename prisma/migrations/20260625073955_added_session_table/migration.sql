-- CreateTable
CREATE TABLE "sessions" (
    "sid" TEXT NOT NULL,
    "expired" BIGINT NOT NULL,
    "sess" TEXT NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("sid")
);
