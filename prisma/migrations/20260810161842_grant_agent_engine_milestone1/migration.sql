-- CreateEnum
CREATE TYPE "OrganizationProfileStatus" AS ENUM ('ACTIVE', 'PENDING_OWNER_CONFIRMATION', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "GrantMatchConfidence" AS ENUM ('NORMAL', 'PROVISIONAL', 'INSUFFICIENT');

-- CreateEnum
CREATE TYPE "GrantMatchCanApply" AS ENUM ('YES', 'LIKELY', 'NO', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "GrantMatchEligibilityStatus" AS ENUM ('ELIGIBLE', 'NOT_ELIGIBLE', 'UNKNOWN_NEEDS_VERIFICATION');

-- CreateEnum
CREATE TYPE "GrantMatchDecision" AS ENUM ('NEW', 'APPROVED', 'REJECTED', 'SAVED_FOR_LATER', 'NEEDS_RESEARCH');

-- CreateEnum
CREATE TYPE "GrantScoutRunStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED', 'PARTIAL', 'SKIPPED');

-- CreateEnum
CREATE TYPE "GrantFormFieldStatus" AS ENUM ('COMPLETE', 'MISSING', 'MANUAL_REQUIRED', 'NEEDS_REVIEW');

-- CreateEnum
CREATE TYPE "GrantFormFieldSource" AS ENUM ('APPROVED_PROFILE', 'APPROVED_DOCUMENT', 'MANUAL', 'PRIOR_ANSWER');

-- AlterTable
ALTER TABLE "GrantApplicationSection" ADD COLUMN     "reusedFromSectionId" TEXT;

-- AlterTable
ALTER TABLE "GrantOpportunity" ADD COLUMN     "dedupeKey" TEXT,
ADD COLUMN     "duplicateOfId" TEXT;

-- AlterTable
ALTER TABLE "GrantSource" ADD COLUMN     "fetcherKey" TEXT,
ADD COLUMN     "isApprovedForAutoScout" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastScoutRunAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "profileStatus" "OrganizationProfileStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateTable
CREATE TABLE "GrantOrgMatch" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "matchScore" INTEGER,
    "scoreConfidence" "GrantMatchConfidence" NOT NULL DEFAULT 'INSUFFICIENT',
    "canApplyDirectly" "GrantMatchCanApply" NOT NULL DEFAULT 'UNKNOWN',
    "couldBeVendorPartner" BOOLEAN NOT NULL DEFAULT false,
    "eligibilityStatus" "GrantMatchEligibilityStatus" NOT NULL DEFAULT 'UNKNOWN_NEEDS_VERIFICATION',
    "fitRationale" TEXT,
    "informationGaps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reviewDecision" "GrantMatchDecision" NOT NULL DEFAULT 'NEW',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "scoutRunId" TEXT,
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GrantOrgMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrantMatchDecisionLog" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "fromDecision" "GrantMatchDecision",
    "toDecision" "GrantMatchDecision" NOT NULL,
    "note" TEXT,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GrantMatchDecisionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrantScoutRun" (
    "id" TEXT NOT NULL,
    "status" "GrantScoutRunStatus" NOT NULL DEFAULT 'RUNNING',
    "triggeredBy" TEXT NOT NULL,
    "sourcesQueried" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sourceResults" JSONB,
    "totalFound" INTEGER NOT NULL DEFAULT 0,
    "totalNew" INTEGER NOT NULL DEFAULT 0,
    "totalDuplicates" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "GrantScoutRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrantScoutSchedule" (
    "id" TEXT NOT NULL,
    "cronExpression" TEXT NOT NULL DEFAULT '0 7 * * *',
    "timezone" TEXT NOT NULL DEFAULT 'America/Indiana/Indianapolis',
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "organizationIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GrantScoutSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrantFormField" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "fieldLabel" TEXT NOT NULL,
    "fieldType" TEXT NOT NULL DEFAULT 'TEXT',
    "proposedValue" TEXT,
    "sourceType" "GrantFormFieldSource",
    "sourceRef" TEXT,
    "status" "GrantFormFieldStatus" NOT NULL DEFAULT 'MISSING',
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GrantFormField_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GrantOrgMatch_organizationId_reviewDecision_idx" ON "GrantOrgMatch"("organizationId", "reviewDecision");

-- CreateIndex
CREATE INDEX "GrantOrgMatch_opportunityId_idx" ON "GrantOrgMatch"("opportunityId");

-- CreateIndex
CREATE UNIQUE INDEX "GrantOrgMatch_opportunityId_organizationId_key" ON "GrantOrgMatch"("opportunityId", "organizationId");

-- CreateIndex
CREATE INDEX "GrantMatchDecisionLog_matchId_idx" ON "GrantMatchDecisionLog"("matchId");

-- CreateIndex
CREATE INDEX "GrantScoutRun_status_idx" ON "GrantScoutRun"("status");

-- CreateIndex
CREATE INDEX "GrantFormField_applicationId_idx" ON "GrantFormField"("applicationId");

-- CreateIndex
CREATE INDEX "GrantOpportunity_dedupeKey_idx" ON "GrantOpportunity"("dedupeKey");

-- AddForeignKey
ALTER TABLE "GrantOpportunity" ADD CONSTRAINT "GrantOpportunity_duplicateOfId_fkey" FOREIGN KEY ("duplicateOfId") REFERENCES "GrantOpportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantApplicationSection" ADD CONSTRAINT "GrantApplicationSection_reusedFromSectionId_fkey" FOREIGN KEY ("reusedFromSectionId") REFERENCES "GrantApplicationSection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantOrgMatch" ADD CONSTRAINT "GrantOrgMatch_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "GrantOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantOrgMatch" ADD CONSTRAINT "GrantOrgMatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantOrgMatch" ADD CONSTRAINT "GrantOrgMatch_scoutRunId_fkey" FOREIGN KEY ("scoutRunId") REFERENCES "GrantScoutRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantMatchDecisionLog" ADD CONSTRAINT "GrantMatchDecisionLog_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "GrantOrgMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantFormField" ADD CONSTRAINT "GrantFormField_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "GrantApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
