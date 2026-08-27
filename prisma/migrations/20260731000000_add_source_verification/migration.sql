CREATE TYPE "SourceVerificationStatus" AS ENUM (
  'UNVERIFIED',
  'OFFICIAL_SOURCE_RETRIEVED',
  'NEEDS_MANUAL_REVIEW',
  'VERIFIED_BY_USER',
  'CLOSED',
  'ARCHIVED'
);

ALTER TABLE "GrantOpportunity"
  ADD COLUMN "verificationStatus" "SourceVerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN "extractionWarnings" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
