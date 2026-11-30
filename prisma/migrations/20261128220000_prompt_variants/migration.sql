-- Prompt variants: each agent can keep several independent prompt lines (one per country,
-- for example), each with its own working file, version history and production version.
-- Existing agents keep their file and versions in a first variant called "Principal".

-- CreateTable
CREATE TABLE "PromptVariant" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "promptFile" TEXT,
    "baseVersionId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PromptVariant_pkey" PRIMARY KEY ("id")
);

-- One "Principal" variant per agent, carrying over the working file and base version.
INSERT INTO "PromptVariant" ("id", "agentId", "name", "slug", "promptFile", "baseVersionId", "position", "updatedAt")
SELECT 'var_' || a."id", a."id", 'Principal', 'principal', a."promptFile", a."baseVersionId", 0, CURRENT_TIMESTAMP
FROM "Agent" a;

-- AlterTable
ALTER TABLE "Agent" ADD COLUMN "activeVariantId" TEXT;
UPDATE "Agent" SET "activeVariantId" = 'var_' || "id";
ALTER TABLE "Agent" DROP COLUMN "baseVersionId",
DROP COLUMN "promptFile";

-- AlterTable
ALTER TABLE "PromptVersion" ADD COLUMN "variantId" TEXT;
UPDATE "PromptVersion" SET "variantId" = 'var_' || "agentId";
ALTER TABLE "PromptVersion" ALTER COLUMN "variantId" SET NOT NULL;

-- DropIndex
DROP INDEX "PromptVersion_agentId_number_key";

-- CreateIndex
CREATE UNIQUE INDEX "PromptVariant_agentId_slug_key" ON "PromptVariant"("agentId", "slug");
CREATE INDEX "PromptVersion_variantId_status_idx" ON "PromptVersion"("variantId", "status");
CREATE UNIQUE INDEX "PromptVersion_variantId_number_key" ON "PromptVersion"("variantId", "number");

-- AddForeignKey
ALTER TABLE "PromptVariant" ADD CONSTRAINT "PromptVariant_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromptVersion" ADD CONSTRAINT "PromptVersion_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "PromptVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
