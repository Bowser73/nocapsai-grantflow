/**
 * GrantFlow AI — Grants.gov Search Agent
 *
 * POSTs to the Grants.gov REST API, parses results, and upserts them into
 * the GrantOpportunity table. Safe to run concurrently with seeded data —
 * deduplication is by externalId (Grants.gov numeric ID).
 *
 * API docs: https://api.grants.gov/v1/api/search2
 */

import prisma from "@/lib/db/prisma";
import { startAgentRun, completeAgentRun, failAgentRun } from "@/lib/agents/logger";
import type { SearchAgentInput, SearchAgentOutput, GrantOpportunityResult } from "@/types";

// ─── Grants.gov API types ─────────────────────────────────────────────────────

interface GrantsGovHit {
  id: string;
  number?: string;
  title: string;
  agencyName?: string;
  agencyCode?: string;
  openDate?: string;       // "MM/DD/YYYY"
  closeDate?: string;      // "MM/DD/YYYY"
  awardCeiling?: number;
  awardFloor?: number;
  oppStatus?: string;      // "posted" | "forecasted" | "closed"
  synopsis?: string;
  applicantTypes?: string[];
  fundingCategories?: string[];
  fundingInstrumentTypes?: string[];
}

interface GrantsGovResponse {
  hitCount: number;
  oppHits: GrantsGovHit[];
}

// ─── Category code → label ────────────────────────────────────────────────────

const CATEGORY_MAP: Record<string, string> = {
  ACA: "Affordable Care Act",
  AG:  "Agriculture",
  AR:  "Arts",
  BC:  "Business & Commerce",
  CD:  "Community Development",
  CP:  "Consumer Protection",
  DPR: "Disaster Prevention & Relief",
  ED:  "Education",
  ELT: "Employment, Labor & Training",
  EN:  "Energy",
  ENV: "Environment",
  FN:  "Food & Nutrition",
  HL:  "Health",
  HO:  "Housing",
  HU:  "Humanities",
  IIJ: "Infrastructure Investment & Jobs",
  IS:  "Information & Statistics",
  ISS: "Income Security & Social Services",
  LJL: "Law, Justice & Legal Services",
  NR:  "Natural Resources",
  OZ:  "Opportunity Zone Benefits",
  RD:  "Regional Development",
  ST:  "Science & Technology",
  T:   "Transportation",
  O:   "Other",
};

const APPLICANT_TYPE_MAP: Record<string, string> = {
  "00": "State governments",
  "01": "County governments",
  "02": "City or township governments",
  "04": "Special district governments",
  "05": "Independent school districts",
  "06": "Public/state-controlled universities",
  "07": "Native American tribal governments",
  "08": "Public/Indian housing authorities",
  "11": "Other native American tribal organizations",
  "12": "Nonprofits with 501(c)(3) status",
  "13": "Nonprofits without 501(c)(3) status",
  "20": "Private institutions of higher education",
  "21": "Individuals",
  "22": "For-profit organizations",
  "23": "Small businesses",
  "25": "Nonprofits",
  "99": "Unrestricted",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseGrantsGovDate(dateStr: string | undefined): Date | undefined {
  if (!dateStr) return undefined;
  // Format: "MM/DD/YYYY"
  const [month, day, year] = dateStr.split("/").map(Number);
  if (!month || !day || !year) return undefined;
  return new Date(year, month - 1, day);
}

function mapCategory(codes: string[] | undefined): string {
  if (!codes?.length) return "General";
  const label = CATEGORY_MAP[codes[0]];
  return label ?? codes[0];
}

function mapApplicantTypes(codes: string[] | undefined): string[] {
  if (!codes?.length) return [];
  return codes.map((c) => APPLICANT_TYPE_MAP[c] ?? c);
}

function buildSourceUrl(id: string): string {
  return `https://grants.gov/search-grants?id=${id}`;
}

function safeDesc(text: string | undefined): string {
  if (!text) return "See grant listing for details.";
  return text.slice(0, 2000);
}

// ─── Org type → Grants.gov applicant type code mapping ───────────────────────

const ORG_TYPE_TO_APPLICANT_CODES: Record<string, string[]> = {
  NONPROFIT_501C3:   ["12", "13", "25"],
  SMALL_BUSINESS:    ["22", "23"],
  SCHOOL_K12:        ["05"],
  HIGHER_EDUCATION:  ["06", "20"],
  GOVERNMENT:        ["00", "01", "02", "04"],
  TRIBAL:            ["07", "11"],
  COMMUNITY_GROUP:   ["12", "13", "25"],
  INDIVIDUAL:        ["21"],
};

// Categories strongly associated with non-software domains; used to deprioritize
// (not remove) results that have zero overlap with the requested applicant type.
const SPECIALIZED_CATEGORIES = new Set(["EN", "AG", "NR", "ACA"]);

function resolveApplicantCodes(orgTypes: string[] | undefined): string[] | undefined {
  if (!orgTypes?.length) return undefined;
  const codes = new Set<string>();
  for (const ot of orgTypes) {
    const mapped = ORG_TYPE_TO_APPLICANT_CODES[ot];
    if (mapped) mapped.forEach((c) => codes.add(c));
  }
  return codes.size > 0 ? Array.from(codes) : undefined;
}

// ─── Main agent function ──────────────────────────────────────────────────────

export async function runSearchAgent(
  input: SearchAgentInput
): Promise<SearchAgentOutput> {
  const agentRun = await startAgentRun({
    agentType: "SEARCH",
    applicationId: input.applicationId,
    triggeredById: input.triggeredById,
    inputPayload: { query: input.query, filters: input.filters } as never,
  });

  const startTime = Date.now();

  try {
    const apiKey = process.env.GRANTS_GOV_API_KEY;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(apiKey ? { "Grants-Api-Key": apiKey } : {}),
    };

    const applicantCodes = resolveApplicantCodes(input.filters?.orgTypes);

    // Build request body — fetch more rows so post-filter still returns useful results
    const body: Record<string, unknown> = {
      keyword: input.query || "nonprofit community",
      oppStatuses: "posted",
      rows: 50,
      sortBy: "openDate|desc",
      ...(applicantCodes ? { applicantTypes: applicantCodes } : {}),
      ...(input.filters?.awardMin != null
        ? { awardCeilingFrom: input.filters.awardMin }
        : {}),
      ...(input.filters?.awardMax != null
        ? { awardCeilingTo: input.filters.awardMax }
        : {}),
      ...(input.filters?.deadlineBefore != null
        ? {
            closeDateRange: `01/01/2020-${input.filters.deadlineBefore
              .toLocaleDateString("en-US")
              .replace(/\//g, "/")}`,
          }
        : {}),
    };

    const res = await fetch(
      "https://api.grants.gov/v1/api/search2",
      {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!res.ok) {
      throw new Error(`Grants.gov API error: ${res.status} ${res.statusText}`);
    }

    const envelope = (await res.json()) as { errorcode?: number; data?: GrantsGovResponse };
    if (envelope.errorcode !== 0 || !Array.isArray(envelope.data?.oppHits)) {
      throw new Error("Grants.gov returned an invalid search response.");
    }
    const data = envelope.data;
    const hits = data.oppHits;

    // ── Post-fetch relevance filter ──────────────────────────────────────────
    // When org types were requested, deprioritize hits whose funding categories
    // are specialized domains with no applicant-type overlap. Keep all 99-code
    // (unrestricted) grants and anything matching the requested types.
    const filteredHits = applicantCodes
      ? hits.filter((hit) => {
          const cats = hit.fundingCategories ?? [];
          const types = hit.applicantTypes ?? [];
          // Keep if unrestricted or matches requested org types
          if (types.includes("99") || types.some((t) => applicantCodes.includes(t))) return true;
          // Keep if no funding category or category is not in specialized set
          if (!cats.length || !cats.every((c) => SPECIALIZED_CATEGORIES.has(c))) return true;
          return false;
        })
      : hits;

    // ── Upsert each hit into GrantOpportunity ────────────────────────────────
    const results: GrantOpportunityResult[] = [];

    for (const hit of filteredHits.slice(0, 25)) {
      const deadline = parseGrantsGovDate(hit.closeDate);
      const category = mapCategory(hit.fundingCategories);
      const eligibleOrgTypes = mapApplicantTypes(hit.applicantTypes);
      const sourceUrl = buildSourceUrl(hit.id);
      const isActive = hit.oppStatus === "posted" || hit.oppStatus === "forecasted";

      const mapped = {
        title: hit.title,
        funder: hit.agencyName ?? "Federal Agency",
        description: safeDesc(hit.synopsis),
        category,
        focusAreas: hit.fundingCategories ?? [],
        sourceUrl,
        dataQuality: "VERIFIED" as const,
        verificationStatus: "OFFICIAL_SOURCE_RETRIEVED" as const,
        extractionWarnings: [] as string[],
        isActive,
        deadline: deadline ?? null,
        awardMin: hit.awardFloor ?? null,
        awardMax: hit.awardCeiling ?? null,
        externalId: hit.id,
        originSource: "GRANTS_GOV",
        eligibility: eligibleOrgTypes.join(", ") || null,
        lastVerified: new Date(),
      };

      await (prisma.grantOpportunity as unknown as { upsert: (args: unknown) => Promise<unknown> }).upsert({
        where: { externalId: hit.id },
        create: mapped,
        update: {
          title: mapped.title,
          funder: mapped.funder,
          description: mapped.description,
          category: mapped.category,
          deadline: mapped.deadline,
          awardMin: mapped.awardMin,
          awardMax: mapped.awardMax,
          isActive: mapped.isActive,
          lastVerified: mapped.lastVerified,
          verificationStatus: mapped.verificationStatus,
        },
      });

      results.push({
        id: hit.id,  // Use Grants.gov ID for dedup display
        title: hit.title,
        funder: hit.agencyName ?? "Federal Agency",
        description: safeDesc(hit.synopsis),
        category,
        awardMin: hit.awardFloor,
        awardMax: hit.awardCeiling,
        deadline,
        sourceUrl,
        dataQuality: "VERIFIED",
      });
    }

    const durationMs = Date.now() - startTime;

    await completeAgentRun(agentRun.id, {
      outputPayload: { count: results.length, query: input.query } as never,
      model: "grants-gov-api",
      durationMs,
      totalTokens: 0,
    });

    const filteredNote = applicantCodes && filteredHits.length < hits.length
      ? ` (${hits.length - filteredHits.length} results in unrelated funding categories were excluded)`
      : "";

    return {
      opportunities: results,
      totalFound: data.hitCount,
      sourcesQueried: ["grants.gov"],
      sourceStatuses: [
        {
          name: "Grants.gov",
          type: "FEDERAL",
          status: "searched",
          message: `Federal Grants.gov opportunities were searched.${filteredNote}`,
        },
        {
          name: "Local, community, corporate, and private foundations",
          type: "LOCAL_PRIVATE",
          status: "not_searched",
          message: "These sources are not listed in Grants.gov and require official website import or manual verification.",
        },
      ],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await failAgentRun(agentRun.id, message);
    throw error;
  }
}
