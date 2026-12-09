-- Add grant workflow routing without changing existing application records.
CREATE TYPE "GrantEligibilityTag" AS ENUM (
  'DIRECT_NOCAPSAI_ELIGIBLE',
  'PARTNER_OR_CLIENT_ELIGIBLE',
  'WATCHLIST_ONLY',
  'NOT_ELIGIBLE'
);

CREATE TYPE "GrantWritingStage" AS ENUM (
  'FOUND',
  'ELIGIBILITY_REVIEW',
  'DOCUMENTS_NEEDED',
  'DRAFTING',
  'BUDGET_DRAFT',
  'INTERNAL_REVIEW',
  'CLIENT_REVIEW',
  'READY_TO_SUBMIT',
  'SUBMITTED',
  'AWARDED',
  'REJECTED',
  'WATCHLIST'
);

ALTER TABLE "GrantOpportunity"
  ADD COLUMN "eligibilityTag" "GrantEligibilityTag" NOT NULL DEFAULT 'WATCHLIST_ONLY',
  ADD COLUMN "applicantOrganization" TEXT,
  ADD COLUMN "applicantTypeRequired" TEXT,
  ADD COLUMN "nocapsCanApplyDirectly" BOOLEAN,
  ADD COLUMN "nocapsCanParticipateAsPartner" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "partnerClientName" TEXT,
  ADD COLUMN "applicationStatus" "GrantWritingStage" NOT NULL DEFAULT 'FOUND',
  ADD COLUMN "nextAction" TEXT,
  ADD COLUMN "riskNotes" TEXT,
  ADD COLUMN "eligibilityNotes" TEXT,
  ADD COLUMN "fundingAmount" TEXT,
  ADD COLUMN "matchRequirement" TEXT,
  ADD COLUMN "samUeiRequirement" TEXT;

CREATE INDEX "GrantOpportunity_eligibilityTag_idx" ON "GrantOpportunity"("eligibilityTag");
CREATE INDEX "GrantOpportunity_applicationStatus_idx" ON "GrantOpportunity"("applicationStatus");
CREATE INDEX "GrantOpportunity_partnerClientName_idx" ON "GrantOpportunity"("partnerClientName");
