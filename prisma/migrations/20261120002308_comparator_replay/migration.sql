/*
  Warnings:

  - Added the required column `updatedAt` to the `Comparison` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ComparisonMode" AS ENUM ('SINGLE_TURN', 'REPLAY');

-- AlterTable
ALTER TABLE "Comparison" ADD COLUMN     "mode" "ComparisonMode" NOT NULL DEFAULT 'SINGLE_TURN',
ADD COLUMN     "sourceConversationId" TEXT,
ADD COLUMN     "status" "RunStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "title" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "userMessage" SET DEFAULT '';

-- AlterTable
ALTER TABLE "ComparisonEntry" ADD COLUMN     "status" "RunStatus" NOT NULL DEFAULT 'PENDING';

-- CreateTable
CREATE TABLE "ComparisonTurn" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "userMessage" TEXT NOT NULL,
    "responseText" TEXT NOT NULL DEFAULT '',
    "parsed" JSONB,
    "llmCallId" TEXT,
    "renderedPromptId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComparisonTurn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ComparisonTurn_entryId_index_key" ON "ComparisonTurn"("entryId", "index");

-- CreateIndex
CREATE INDEX "Comparison_agentId_createdAt_idx" ON "Comparison"("agentId", "createdAt");

-- AddForeignKey
ALTER TABLE "Comparison" ADD CONSTRAINT "Comparison_sourceConversationId_fkey" FOREIGN KEY ("sourceConversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComparisonTurn" ADD CONSTRAINT "ComparisonTurn_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "ComparisonEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
