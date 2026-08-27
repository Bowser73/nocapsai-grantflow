/**
 * Manual Opportunity API
 * POST — Create a user-verified grant opportunity (not from Grants.gov or seed data).
 *
 * dataQuality is set to USER_ADDED (MANUAL_REVIEW does not exist in the schema enum).
 * originSource is set to "MANUAL" (string field — no schema change required).
 * submissionMethod defaults to ONLINE_PORTAL.
 * isActive defaults to true.
 *
 * sourceUrl is required and must be a valid URL.
 * Do not allow unsourced grant opportunities.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { shouldWarnForProfitApplicant } from "@/lib/grant-workflows";
import { normalizeDuplicateKey } from "@/lib/opportunity-import";

// ── Validation schema ─────────────────────────────────────────────────────────

const manualOpportunitySchema = z.object({
  // Required
  title:       z.string().min(2).max(300),
  funder:      z.string().min(2).max(200),
  description: z.string().min(10),
  category:    z.string().min(1).max(100),
  sourceUrl:   z.string().url({ message: "sourceUrl must be a valid URL (include https://)" }),

  // Optional
  focusAreas:          z.array(z.string()).optional().default([]),
  eligibility:         z.string().optional().nullable(),
  eligibilityTag:      z.enum([
    "DIRECT_NOCAPSAI_ELIGIBLE",
    "PARTNER_OR_CLIENT_ELIGIBLE",
    "WATCHLIST_ONLY",
    "NOT_ELIGIBLE",
  ]).optional().default("WATCHLIST_ONLY"),
  applicantOrganization: z.string().optional().nullable(),
  applicantTypeRequired: z.string().optional().nullable(),
  opportunityType:     z.string().min(1).max(80),
  openDate:            z.string().optional().nullable(),
  nocapsCanApplyDirectly: z.boolean().optional().nullable(),
  nocapsCanParticipateAsPartner: z.boolean().optional().default(false),
  partnerClientName:   z.string().optional().nullable(),
  locationRestriction: z.string().optional().nullable(),
  locationStates:      z.array(z.string()).optional().default([]),
  awardMin:            z.number().positive().optional().nullable(),
  awardMax:            z.number().positive().optional().nullable(),
  fundingAmount:       z.string().optional().nullable(),
  matchRequirement:    z.string().optional().nullable(),
  verificationDate:    z.string().min(1),
  verifiedBy:          z.string().min(1).max(120),
  samUeiRequirement:   z.string().optional().nullable(),
  deadline:            z.string().optional().nullable(), // ISO date string from form
  isRolling:           z.boolean().optional().default(false),
  applicationUrl:      z.string().url().optional().nullable().or(z.literal("")),
  requirements:        z.string().optional().nullable(),
  requiredDocuments:   z.array(z.string()).optional().default([]),
  applicationStatus:   z.enum([
    "FOUND",
    "ELIGIBILITY_REVIEW",
    "DOCUMENTS_NEEDED",
    "DRAFTING",
    "BUDGET_DRAFT",
    "INTERNAL_REVIEW",
    "CLIENT_REVIEW",
    "READY_TO_SUBMIT",
    "SUBMITTED",
    "AWARDED",
    "REJECTED",
    "WATCHLIST",
  ]).optional().default("FOUND"),
  nextAction:          z.string().optional().nullable(),
  riskNotes:           z.string().optional().nullable(),
  eligibilityNotes:    z.string().optional().nullable(),
  notes:               z.string().optional().nullable(), // saved to requirements field
  verificationStatus:  z.enum([
    "UNVERIFIED",
    "OFFICIAL_SOURCE_RETRIEVED",
    "NEEDS_MANUAL_REVIEW",
    "VERIFIED_BY_USER",
    "CLOSED",
    "ARCHIVED",
  ]).optional().default("VERIFIED_BY_USER"),
  extractionWarnings:  z.array(z.string()).optional().default([]),
  force:               z.boolean().optional().default(false),
});

type ManualOpportunityInput = z.infer<typeof manualOpportunitySchema>;

// ── POST handler ──────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Validate
  const parsed = manualOpportunitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const data: ManualOpportunityInput = parsed.data;

  if (!data.applicantTypeRequired?.trim()) {
    return NextResponse.json(
      { error: "Validation failed", details: { applicantTypeRequired: ["Applicant type is required."] } },
      { status: 400 }
    );
  }
  if (!data.matchRequirement?.trim()) {
    return NextResponse.json(
      { error: "Validation failed", details: { matchRequirement: ["Match requirement is required. Enter 'None' if there is no match."] } },
      { status: 400 }
    );
  }
  if (!data.eligibilityNotes?.trim()) {
    return NextResponse.json(
      { error: "Validation failed", details: { eligibilityNotes: ["Eligibility notes are required."] } },
      { status: 400 }
    );
  }
  if (!data.deadline && !data.isRolling) {
    return NextResponse.json(
      { error: "Validation failed", details: { deadline: ["Enter a deadline or mark the opportunity as rolling/no deadline."] } },
      { status: 400 }
    );
  }

  // Coerce empty applicationUrl to null
  const applicationUrl =
    data.applicationUrl && data.applicationUrl.trim() !== ""
      ? data.applicationUrl
      : null;

  // Parse deadline
  let deadline: Date | null = null;
  if (data.deadline && data.deadline.trim() !== "") {
    const parsed = new Date(data.deadline);
    if (!isNaN(parsed.getTime())) {
      deadline = parsed;
    }
  }

  let lastVerified: Date | null = null;
  const verifiedAt = new Date(data.verificationDate);
  if (!isNaN(verifiedAt.getTime())) {
    lastVerified = verifiedAt;
  } else {
    return NextResponse.json(
      { error: "Validation failed", details: { verificationDate: ["Verification date must be valid."] } },
      { status: 400 }
    );
  }

  const verificationNotes = [
    `Opportunity type: ${data.opportunityType}`,
    data.openDate ? `Open date: ${data.openDate}` : "Open date: Unknown",
    `Deadline status: ${data.isRolling ? "Rolling/no fixed deadline" : data.deadline}`,
    `Match requirement: ${data.matchRequirement}`,
    `Verified by: ${data.verifiedBy}`,
    `Verification date: ${data.verificationDate}`,
  ].join("\n");

  // Merge notes into requirements
  const requirements = [verificationNotes, data.requirements, data.notes]
    .filter(Boolean)
    .join("\n\n")
    .trim() || null;

  const riskNotes = [
    data.riskNotes,
    shouldWarnForProfitApplicant({
      eligibilityTag: data.eligibilityTag,
      applicantTypeRequired: data.applicantTypeRequired,
      nocapsCanApplyDirectly: data.nocapsCanApplyDirectly,
    })
      ? "This opportunity may still be useful, but NoCapsAI should not be listed as the applicant unless the funder allows for-profit entities. Consider assigning this to an eligible partner or client."
      : null,
  ]
    .filter(Boolean)
    .join("\n\n")
    .trim() || null;

  const titleKey = normalizeDuplicateKey(data.title);
  const funderKey = normalizeDuplicateKey(data.funder);
  const sourceKey = normalizeDuplicateKey(data.sourceUrl);
  const applicationKey = normalizeDuplicateKey(applicationUrl);
  const duplicateCandidates = await prisma.grantOpportunity.findMany({
    where: {
      OR: [
        { sourceUrl: { equals: data.sourceUrl, mode: Prisma.QueryMode.insensitive } },
        ...(applicationUrl ? [{ applicationUrl: { equals: applicationUrl, mode: Prisma.QueryMode.insensitive } }] : []),
        { title: { contains: data.title.slice(0, 80), mode: Prisma.QueryMode.insensitive } },
      ],
    },
    select: { id: true, title: true, funder: true, sourceUrl: true, applicationUrl: true },
    take: 10,
  });
  const duplicate = duplicateCandidates.find((candidate) => {
    const sameSource = sourceKey && normalizeDuplicateKey(candidate.sourceUrl) === sourceKey;
    const sameApplication =
      applicationKey && normalizeDuplicateKey(candidate.applicationUrl) === applicationKey;
    const sameTitleFunder =
      normalizeDuplicateKey(candidate.title) === titleKey &&
      normalizeDuplicateKey(candidate.funder) === funderKey;
    return sameSource || sameApplication || sameTitleFunder;
  });

  if (duplicate && !data.force) {
    return NextResponse.json(
      { error: "Likely duplicate opportunity found.", duplicate },
      { status: 409 }
    );
  }

  try {
    const opportunity = await prisma.grantOpportunity.create({
      data: {
        title:               data.title.trim(),
        funder:              data.funder.trim(),
        description:         data.description.trim(),
        category:            data.category.trim(),
        focusAreas:          data.focusAreas,
        eligibility:         data.eligibility ?? null,
        eligibilityTag:      data.eligibilityTag,
        applicantOrganization: data.applicantOrganization ?? null,
        applicantTypeRequired: data.applicantTypeRequired ?? null,
        nocapsCanApplyDirectly: data.nocapsCanApplyDirectly ?? null,
        nocapsCanParticipateAsPartner: data.nocapsCanParticipateAsPartner,
        partnerClientName:   data.partnerClientName ?? null,
        locationRestriction: data.locationRestriction ?? null,
        locationStates:      data.locationStates,
        awardMin:            data.awardMin ?? null,
        awardMax:            data.awardMax ?? null,
        fundingAmount:       data.fundingAmount ?? null,
        matchRequirement:    data.matchRequirement ?? null,
        samUeiRequirement:   data.samUeiRequirement ?? null,
        deadline,
        isRolling:           data.isRolling,
        applicationUrl,
        sourceUrl:           data.sourceUrl.trim(),
        requirements,
        requiredDocuments:   data.requiredDocuments,
        applicationStatus:   data.applicationStatus,
        nextAction:          data.nextAction ?? null,
        riskNotes,
        eligibilityNotes:    data.eligibilityNotes ?? null,

        // Controlled defaults — not exposed to user
        isActive:         true,
        originSource:     "MANUAL",
        dataQuality:      "USER_ADDED",
        verificationStatus: data.verificationStatus as never,
        extractionWarnings: data.extractionWarnings,
        lastVerified,
        submissionMethod: "ONLINE_PORTAL",
      },
    });

    return NextResponse.json(
      { success: true, data: { id: opportunity.id, title: opportunity.title } },
      { status: 201 }
    );
  } catch (error) {
    console.error("[manual-opportunity] create error:", error);
    return NextResponse.json({ error: "Failed to save opportunity." }, { status: 500 });
  }
}
