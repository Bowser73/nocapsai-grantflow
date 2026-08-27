import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import {
  fetchOfficialOpportunity,
  ImportValidationError,
  normalizeDuplicateKey,
  type ImportedOpportunityDraft,
  type VerificationStatus,
} from "@/lib/opportunity-import";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const saveSchema = z.object({
  title: z.string().min(2).max(300),
  funder: z.string().min(2).max(200),
  programName: z.string().optional().nullable(),
  description: z.string().min(10),
  geographicEligibility: z.string().optional().nullable(),
  applicantEligibility: z.string().optional().nullable(),
  fundingMin: z.number().positive().optional().nullable(),
  fundingMax: z.number().positive().optional().nullable(),
  recommendedRequest: z.string().optional().nullable(),
  interestDeadline: z.string().optional().nullable(),
  applicationDeadline: z.string().optional().nullable(),
  applicationStages: z.array(z.string()).optional().default([]),
  focusAreas: z.array(z.string()).optional().default([]),
  requiredDocuments: z.array(z.string()).optional().default([]),
  officialApplicationUrl: z.string().optional().nullable(),
  contactInformation: z.string().optional().nullable(),
  sourceUrl: z.string().url(),
  dateChecked: z.string(),
  verificationStatus: z.enum([
    "UNVERIFIED",
    "OFFICIAL_SOURCE_RETRIEVED",
    "NEEDS_MANUAL_REVIEW",
    "VERIFIED_BY_USER",
    "CLOSED",
    "ARCHIVED",
  ]),
  extractionWarnings: z.array(z.string()).optional().default([]),
  saveAction: z.enum(["INTERESTED", "RESEARCHING", "WATCHLIST", "START_APPLICATION"]).default("RESEARCHING"),
});

function parseDeadline(value?: string | null): Date | null {
  if (!value || value === "Not stated on retrieved source") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function findDuplicate(input: { title: string; funder: string; sourceUrl: string; applicationUrl?: string | null }) {
  const titleKey = normalizeDuplicateKey(input.title);
  const funderKey = normalizeDuplicateKey(input.funder);
  const sourceKey = normalizeDuplicateKey(input.sourceUrl);
  const applicationKey = normalizeDuplicateKey(input.applicationUrl);

  const candidates = await prisma.grantOpportunity.findMany({
    where: {
      OR: [
        { sourceUrl: { equals: input.sourceUrl, mode: Prisma.QueryMode.insensitive } },
        ...(input.applicationUrl ? [{ applicationUrl: { equals: input.applicationUrl, mode: Prisma.QueryMode.insensitive } }] : []),
        { title: { contains: input.title.slice(0, 80), mode: Prisma.QueryMode.insensitive } },
      ],
    },
    select: { id: true, title: true, funder: true, sourceUrl: true, applicationUrl: true },
    take: 10,
  });

  return candidates.find((candidate) => {
    const sameSource = sourceKey && normalizeDuplicateKey(candidate.sourceUrl) === sourceKey;
    const sameApplication =
      applicationKey && normalizeDuplicateKey(candidate.applicationUrl) === applicationKey;
    const sameTitleFunder =
      normalizeDuplicateKey(candidate.title) === titleKey &&
      normalizeDuplicateKey(candidate.funder) === funderKey;
    return sameSource || sameApplication || sameTitleFunder;
  });
}

function buildRequirements(data: z.infer<typeof saveSchema>): string {
  return [
    data.programName ? `Program name: ${data.programName}` : null,
    `Source verification status: ${data.verificationStatus}`,
    `Date checked: ${data.dateChecked}`,
    data.interestDeadline ? `Interest-form deadline: ${data.interestDeadline}` : null,
    data.applicationDeadline ? `Full-application deadline: ${data.applicationDeadline}` : null,
    data.applicationStages.length ? `Application stages: ${data.applicationStages.join(", ")}` : null,
    data.contactInformation ? `Contact information: ${data.contactInformation}` : null,
    data.recommendedRequest ? `AI recommended request note: ${data.recommendedRequest}` : null,
    data.extractionWarnings.length ? `Extraction warnings:\n- ${data.extractionWarnings.join("\n- ")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { action?: string; url?: string; draft?: ImportedOpportunityDraft; force?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.action === "preview") {
    if (!body.url) {
      return NextResponse.json({ error: "Official URL is required." }, { status: 400 });
    }
    try {
      const draft = await fetchOfficialOpportunity(body.url);
      return NextResponse.json({ success: true, draft });
    } catch (error) {
      const message =
        error instanceof ImportValidationError
          ? error.message
          : "The source could not be imported. Open it manually and add the opportunity if needed.";
      console.error("[opportunity-import] preview error:", error);
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  if (body.action !== "save") {
    return NextResponse.json({ error: "Unsupported import action." }, { status: 400 });
  }

  const parsed = saveSchema.safeParse(body.draft);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Review the imported fields before saving.", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const applicationUrl =
    data.officialApplicationUrl && data.officialApplicationUrl !== "Not stated on retrieved source"
      ? data.officialApplicationUrl
      : null;
  const duplicate = await findDuplicate({
    title: data.title,
    funder: data.funder,
    sourceUrl: data.sourceUrl,
    applicationUrl,
  });

  if (duplicate && !body.force) {
    return NextResponse.json(
      { error: "Likely duplicate opportunity found.", duplicate },
      { status: 409 }
    );
  }

  const deadline = parseDeadline(data.applicationDeadline);
  const opportunity = await prisma.grantOpportunity.create({
    data: {
      title: data.title.trim(),
      funder: data.funder.trim(),
      description: data.description.trim(),
      category: data.focusAreas[0] ?? "Imported Opportunity",
      focusAreas: data.focusAreas,
      eligibility: data.applicantEligibility || null,
      locationRestriction: data.geographicEligibility || null,
      awardMin: data.fundingMin ?? null,
      awardMax: data.fundingMax ?? null,
      fundingAmount:
        data.fundingMin != null || data.fundingMax != null
          ? `${data.fundingMin ?? "Not stated"} - ${data.fundingMax ?? "Not stated"}`
          : null,
      deadline,
      isRolling: !deadline,
      applicationUrl,
      sourceUrl: data.sourceUrl,
      requirements: buildRequirements(data),
      requiredDocuments: data.requiredDocuments,
      nextAction:
        data.saveAction === "START_APPLICATION"
          ? "Start application after reviewing unknown requirements."
          : "Review extracted fields against the official source.",
      eligibilityNotes:
        data.applicantEligibility && data.applicantEligibility !== "Not stated on retrieved source"
          ? "Applicant eligibility extracted from retrieved source; review before relying on it."
          : "Not stated on retrieved source.",
      riskNotes: data.extractionWarnings.join("\n") || null,
      applicationStatus: data.saveAction === "WATCHLIST" ? "WATCHLIST" : "ELIGIBILITY_REVIEW",
      dataQuality: data.verificationStatus === "VERIFIED_BY_USER" ? "USER_ADDED" : "SCRAPED",
      verificationStatus: data.verificationStatus as never,
      extractionWarnings: data.extractionWarnings,
      lastVerified: new Date(data.dateChecked),
      originSource: "URL_IMPORT",
      submissionMethod: "ONLINE_PORTAL",
      isActive: true,
    },
  });

  let applicationId: string | null = null;
  if (data.saveAction === "START_APPLICATION") {
    if (!session.user.organizationId) {
      return NextResponse.json({ error: "Select an organization before starting an application." }, { status: 400 });
    }
    const application = await prisma.grantApplication.create({
      data: {
        organizationId: session.user.organizationId,
        opportunityId: opportunity.id,
        deadline,
        portalUrl: applicationUrl ?? data.sourceUrl,
        submissionMethod: "ONLINE_PORTAL",
        submissionNotes:
          "Imported from an official source URL. Review unknown requirements against the funder's page before drafting or submitting.",
      },
    });
    applicationId = application.id;
    const checklistTitles = [
      ...(data.requiredDocuments.length > 0
        ? data.requiredDocuments.map((doc) => `Gather required document: ${doc}`)
        : ["Verify required documents with the official source"]),
      deadline ? "Confirm the next deadline against the official source" : "Confirm deadline or rolling status with the official source",
      applicationUrl ? "Open the official application portal" : "Find the official application URL",
      data.applicantEligibility && data.applicantEligibility !== "Not stated on retrieved source"
        ? "Confirm applicant eligibility before drafting"
        : "Verify applicant eligibility with the funder",
    ];
    await prisma.grantTask.createMany({
      data: checklistTitles.map((title) => ({
        applicationId: application.id,
        title,
        status: "PENDING" as const,
        isAutoGenerated: true,
        dueDate: deadline,
      })),
    });
    await prisma.grantStatusUpdate.create({
      data: {
        applicationId: application.id,
        toStatus: "DRAFTING",
        note: `Application created from imported official source: ${data.sourceUrl}`,
        changedBy: session.user.id,
      },
    });
  }

  return NextResponse.json({
    success: true,
    data: { id: opportunity.id, applicationId },
  });
}
