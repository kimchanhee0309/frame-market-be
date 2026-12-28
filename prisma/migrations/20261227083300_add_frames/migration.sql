-- CreateEnum
CREATE TYPE "FrameStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FrameLayout" AS ENUM ('VERTICAL_FOUR_CUT');

-- CreateTable
CREATE TABLE "frames" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "description" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "status" "FrameStatus" NOT NULL DEFAULT 'DRAFT',
    "layout" "FrameLayout" NOT NULL DEFAULT 'VERTICAL_FOUR_CUT',
    "backgroundColor" VARCHAR(7) NOT NULL DEFAULT '#ffffff',
    "previewImageUrl" TEXT,
    "creatorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "frames_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "frames_status_createdAt_id_idx" ON "frames"("status", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "frames" ADD CONSTRAINT "frames_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "frames"
ADD CONSTRAINT "frames_price_nonnegative"
CHECK ("price" >= 0);