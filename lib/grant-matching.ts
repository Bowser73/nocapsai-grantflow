/**
 * GrantFlow AI — Generic Organization/Opportunity Match Scoring
 *
 * Pure, deterministic, synchronous. No Prisma, no network, no Node-only APIs.
 * Produces the GrantOrgMatch fields (matchScore, scoreConfidence, canApplyDirectly,
 * couldBeVendorPartner, eligibilityStatus, fitRationale, informationGaps) for ANY
 * organization — no organization name, state, or entity type is ever hardcoded here.
 *
 * This module intentionally does NOT reuse lib/opportunity-evaluation.ts, which is
 * hardcoded to a single organization (NoCapsAI LLC, Rushville IN) for the legacy
 * Funding Scout feature. The Grant Agent Engine must work for NoCapsAI LLC, Twizted
 * Journeys, Dedicated Dads / We Help Dads, and any future organization generically.
 *
 * HARD ELIGIBILITY RULES ALWAYS WIN: an explicit applicant-type or geographic
 * mismatch forces NOT_ELIGIBLE / canApplyDirectly "NO" and can never be "rescued" by
 * mission/keyword relevance, no matter how strong the keyword overlap is. Unknown or
 * ambiguous eligibility is never guessed as eligible — it stays
 * UNKNOWN_NEEDS_VERIFICATION until a human or an official source confirms it.
 *
 * Missing information reduces scoreConfidence; it never invents a positive or
 * negative conclusion.
 */

export type MatchScoreConfidence = "NORMAL" | "PROVISIONAL" | "INSUFFICIENT";
export type MatchCanApply = "YES" | "LIKELY" | "NO" | "UNKNOWN";
export type MatchEligibilityStatus =
  | "ELIGIBLE"
  | "NOT_ELIGIBLE"
  | "UNKNOWN_NEEDS_VERIFICATION";

export interface MatchOpportunityInput {
  title: string;
  funder?: string | null;
  description?: string | null;
  category?: string | null;
  focusAreas?: string[] | null;
  eligibility?: string | null;
  applicantTypeRequired?: string | null;
  /** OrgType enum strings, e.g. "NONPROFIT_501C3", "SMALL_BUSINESS". */
  orgTypesAllowed?: string[] | null;
  locationRestriction?: string | null;
  locationStates?: string[] | null;
  awardMin?: number | null;
  awardMax?: number | null;
  deadline?: Date | string | null;
  isRolling?: boolean | null;
  matchRequirement?: string | null;
  samUeiRequirement?: string | null;
  submissionMethod?: string | null;
  sourceUrl?: string | null;
  applicationUrl?: string | null;
}

export interface MatchOrganizationInput {
  name: string;
  /** OrgType enum string, e.g. "SMALL_BUSINESS", "NONPROFIT_501C3". */
  orgType?: string | null;
  state?: string | null;
  geographicArea?: string | null;
  missionStatement?: string | null;
  programsServices?: string | null;
  targetPopulation?: string | null;
  annualBudget?: number | null;
  profileCompleteness?: number | null;
}

export interface OrgMatchResult {
  matchScore: number | null; // 1-10, null when data is too skeletal to score
  scoreConfidence: MatchScoreConfidence;
  canApplyDirectly: MatchCanApply;
  couldBeVendorPartner: boolean;
  eligibilityStatus: MatchEligibilityStatus;
  fitRationale: string;
  informationGaps: string[];
  /** True when the opportunity's deadline has passed and it is not rolling. */
  isExpired: boolean;
}

// ── Text helpers ────────────────────────────────────────────────────────────────

const NONPROFIT_ORG_TYPES = new Set(["NONPROFIT_501C3", "NONPROFIT_501C4", "NONPROFIT_OTHER"]);
const GOVERNMENT_ORG_TYPES = new Set(["GOVERNMENT", "TRIBAL"]);
const FOR_PROFIT_ORG_TYPES = new Set(["SMALL_BUSINESS"]);

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "will", "shall", "are",
  "was", "were", "has", "have", "had", "not", "but", "all", "any", "can",
  "its", "into", "who", "what", "when", "where", "which", "their", "they",
  "our", "your", "may", "must", "such", "these", "those", "each", "other",
  "than", "then", "also", "more", "most", "some", "over", "under", "per",
  "grant", "grants", "program", "programs", "funding", "fund", "application",
  "applications", "applicant", "applicants", "eligible", "eligibility",
  "project", "projects", "opportunity", "opportunities", "organization",
  "organizations", "services", "service", "support", "including", "based",
]);

function tokenize(text: string | null | undefined): Set<string> {
  if (!text) return new Set();
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return new Set(words);
}

function overlapCount(a: Set<string>, b: Set<string>): number {
  let count = 0;
  for (const word of Array.from(a)) if (b.has(word)) count += 1;
  return count;
}

function hasSubstantialText(value: string | null | undefined, minWords = 8): boolean {
  if (!value) return false;
  const text = value.trim();
  if (!text) return false;
  if (/^(unknown|n\/a|na|none|tbd|not stated|not available)$/i.test(text)) return false;
  return text.split(/\s+/).filter(Boolean).length >= minWords;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function toDate(d: Date | string | null | undefined): Date | null {
  if (!d) return null;
  const date = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(date.getTime()) ? null : date;
}

// ── Eligibility (hard rules) ─────────────────────────────────────────────────────

interface EligibilityFinding {
  status: MatchEligibilityStatus;
  canApplyDirectly: MatchCanApply;
  couldBeVendorPartner: boolean;
  hardMismatch: boolean;
  reasons: string[];
  gaps: string[];
}

/** Restrictive phrasing requires an explicit "only"/"must be"/"required" qualifier —
 *  incidental mentions of a sector never trigger a hard rule on their own. */
function textExplicitlyRestrictsTo(text: string, sectorPattern: RegExp): boolean {
  const restrictWord = /\b(only|must be|required|restricted to|limited to)\b/i;
  return sectorPattern.test(text) && restrictWord.test(text);
}

function evaluateEligibility(
  opp: MatchOpportunityInput,
  org: MatchOrganizationInput
): EligibilityFinding {
  const gaps: string[] = [];
  const text = [opp.eligibility ?? "", opp.applicantTypeRequired ?? ""].join(" ").toLowerCase();
  const orgType = (org.orgType ?? "").toUpperCase();
  const allowedTypes = (opp.orgTypesAllowed ?? []).map((t) => t.toUpperCase()).filter(Boolean);

  let hardMismatch = false;
  let couldBeVendorPartner = false;
  const reasons: string[] = [];

  // ── Structured org-type restriction (Grants.gov applicant-type codes or manual entry) ──
  if (allowedTypes.length > 0) {
    if (orgType && allowedTypes.includes(orgType)) {
      reasons.push(`the opportunity explicitly lists ${orgType.replace(/_/g, " ").toLowerCase()} as an eligible applicant type`);
    } else if (orgType) {
      hardMismatch = true;
      reasons.push(
        `the opportunity's eligible applicant types (${allowedTypes.join(", ")}) do not include this organization's type (${orgType})`
      );
      // A for-profit org is often still eligible to partner with an eligible nonprofit/gov applicant.
      couldBeVendorPartner =
        FOR_PROFIT_ORG_TYPES.has(orgType) &&
        allowedTypes.some((t) => NONPROFIT_ORG_TYPES.has(t) || GOVERNMENT_ORG_TYPES.has(t));
    } else {
      gaps.push("organization type is not on file to verify against the opportunity's eligible applicant types");
    }
  } else if (text.trim()) {
    // ── Free-text fallback: only trust EXPLICIT restrictive phrasing ──
    const nonprofitOnly = textExplicitlyRestrictsTo(text, /\b(nonprofit|non-profit|501\(c\)\(3\))\b/);
    const governmentOnly = textExplicitlyRestrictsTo(text, /\b(unit of government|government agenc|municipalit|tribal government)\b/);
    const forProfitExcluded = /\bfor-profit\b.*\b(not eligible|excluded|ineligible|may not apply)\b/.test(text) ||
      /\b(not eligible|excluded|ineligible|may not apply)\b.*\bfor-profit\b/.test(text);

    if ((nonprofitOnly || forProfitExcluded) && FOR_PROFIT_ORG_TYPES.has(orgType)) {
      hardMismatch = true;
      reasons.push("the funder's stated eligibility explicitly restricts this opportunity to nonprofit applicants or excludes for-profit entities");
      couldBeVendorPartner = true;
    } else if (governmentOnly && orgType && !GOVERNMENT_ORG_TYPES.has(orgType)) {
      hardMismatch = true;
      reasons.push("the funder's stated eligibility explicitly restricts this opportunity to government/tribal applicants");
      couldBeVendorPartner = FOR_PROFIT_ORG_TYPES.has(orgType) || NONPROFIT_ORG_TYPES.has(orgType);
    } else if (nonprofitOnly && NONPROFIT_ORG_TYPES.has(orgType)) {
      reasons.push("the funder's stated eligibility is consistent with this organization's nonprofit status");
    } else {
      gaps.push("eligible applicant types were not clearly stated on the opportunity record");
    }
  } else {
    gaps.push("eligible applicant types were not clearly stated on the opportunity record");
  }

  // ── Geography (only a hard rule when BOTH sides are known and explicitly conflict) ──
  const orgState = (org.state ?? "").trim().toUpperCase();
  const restrictionStates = (opp.locationStates ?? []).map((s) => s.toUpperCase()).filter(Boolean);
  if (!hardMismatch && restrictionStates.length > 0) {
    if (orgState) {
      if (restrictionStates.includes(orgState)) {
        reasons.push(`the opportunity's geographic eligibility includes ${orgState}`);
      } else {
        hardMismatch = true;
        reasons.push(
          `the opportunity is explicitly restricted to ${restrictionStates.join(", ")}, which does not include this organization's state (${orgState})`
        );
        couldBeVendorPartner = false;
      }
    } else {
      gaps.push("organization state is not on file to verify geographic eligibility");
    }
  } else if (!hardMismatch && (opp.locationRestriction ?? "").trim()) {
    const restriction = (opp.locationRestriction ?? "").toLowerCase();
    const isNational = /\b(national|nationwide|united states|no restriction|all states)\b/.test(restriction);
    if (!isNational && orgState && !restriction.includes(orgState.toLowerCase())) {
      // Only a soft gap, not a hard rule — free-text location restriction is often
      // imprecise (region names, county names) and must not be guessed as exclusion.
      gaps.push(`geographic eligibility ("${opp.locationRestriction}") could not be confirmed against this organization's location`);
    }
  }

  let status: MatchEligibilityStatus = "UNKNOWN_NEEDS_VERIFICATION";
  let canApplyDirectly: MatchCanApply = "UNKNOWN";

  if (hardMismatch) {
    status = "NOT_ELIGIBLE";
    canApplyDirectly = "NO";
  } else if (reasons.length > 0) {
    // Applicant type is only one requirement; it cannot establish project eligibility.
    canApplyDirectly = "LIKELY";
    gaps.push("Confirm all program-specific requirements, registrations, project scope and current application dates before treating this applicant as eligible.");
  }

  return { status, canApplyDirectly, couldBeVendorPartner, hardMismatch, reasons, gaps };
}

// ── Main scorer ──────────────────────────────────────────────────────────────────

export function scoreOpportunityForOrganization(
  opp: MatchOpportunityInput,
  org: MatchOrganizationInput
): OrgMatchResult {
  const informationGaps: string[] = [];
  const deadline = toDate(opp.deadline);
  const isExpired = Boolean(deadline && deadline.getTime() < Date.now() && opp.isRolling !== true);

  const hasOfficialScope =
    hasSubstantialText(opp.description, 12) || (opp.focusAreas ?? []).filter((a) => a.trim().length > 2).length >= 2;
  const hasFunderName = Boolean(opp.funder && opp.funder.trim() && !/^(unknown|federal agency|agency)$/i.test(opp.funder.trim()));
  const hasAwardInfo = opp.awardMin != null || opp.awardMax != null;
  const hasCategory = Boolean((opp.category ?? "").trim() && (opp.focusAreas?.length ?? 0) > 0);

  const skeletal = !hasOfficialScope && !hasFunderName && !hasAwardInfo && !hasCategory;
  if (!hasOfficialScope) informationGaps.push("official program description/scope was not clearly stated");
  if (!hasFunderName) informationGaps.push("funding agency/funder was not clearly stated");
  if (!deadline && opp.isRolling !== true) informationGaps.push("opportunity deadline or rolling status was not clearly stated");

  const eligibility = evaluateEligibility(opp, org);
  informationGaps.push(...eligibility.gaps);

  // ── Keyword / mission relevance (conservative, structured-field first) ──
  const orgTokens = new Set([
    ...Array.from(tokenize(org.missionStatement)),
    ...Array.from(tokenize(org.programsServices)),
    ...Array.from(tokenize(org.targetPopulation)),
  ]);
  const structuredOppTokens = new Set([
    ...Array.from(tokenize(opp.category)),
    ...(opp.focusAreas ?? []).flatMap((a) => Array.from(tokenize(a))),
  ]);
  const freeTextOppTokens = tokenize(opp.description);

  const structuredOverlap = overlapCount(orgTokens, structuredOppTokens);
  const freeTextOverlap = overlapCount(orgTokens, freeTextOppTokens);

  let relevanceBonus = 0;
  const relevanceReasons: string[] = [];
  if (structuredOverlap >= 3) {
    relevanceBonus += 2;
    relevanceReasons.push("strong overlap between the organization's mission/services and the opportunity's stated category/focus areas");
  } else if (structuredOverlap >= 1) {
    relevanceBonus += 1;
    relevanceReasons.push("some overlap between the organization's mission/services and the opportunity's stated category/focus areas");
  } else if (freeTextOverlap >= 4) {
    // Free-text-only overlap is weighted much lower and capped — generic word
    // overlap in a long description is not a reliable relevance signal on its own.
    relevanceBonus += 1;
    relevanceReasons.push("some keyword overlap between the organization's mission and the opportunity description (unstructured — verify manually)");
  }
  if (structuredOverlap === 0 && freeTextOverlap === 0 && hasOfficialScope && orgTokens.size > 0) {
    informationGaps.push("no clear keyword overlap found between the organization's mission/services and this opportunity");
  }

  // ── Geography bonus (only when a positive signal actually exists) ──
  let geographyBonus = 0;
  const orgState = (org.state ?? "").toUpperCase();
  if (orgState && (opp.locationStates ?? []).map((s) => s.toUpperCase()).includes(orgState)) {
    geographyBonus += 1;
  }

  // ── Assemble score ──
  let matchScore: number | null;
  let scoreConfidence: MatchScoreConfidence;

  if (skeletal) {
    matchScore = null;
    scoreConfidence = "INSUFFICIENT";
  } else if (eligibility.hardMismatch) {
    // Confident about the mismatch itself, even though the fit is poor.
    matchScore = 1;
    scoreConfidence = "NORMAL";
  } else {
    let score = 5 + relevanceBonus + geographyBonus;
    if (eligibility.status === "ELIGIBLE") score += 1;
    if (isExpired) score -= 2;
    score = clamp(score, 1, 10);
    matchScore = score;

    const missingSignals = informationGaps.length;
    if (missingSignals >= 3 || (org.profileCompleteness ?? 100) < 30) {
      scoreConfidence = "INSUFFICIENT";
    } else if (missingSignals >= 1 || (org.profileCompleteness ?? 100) < 50 || eligibility.status === "UNKNOWN_NEEDS_VERIFICATION") {
      scoreConfidence = "PROVISIONAL";
    } else {
      scoreConfidence = "NORMAL";
    }
  }

  if ((org.profileCompleteness ?? 100) < 50) {
    informationGaps.push("organization profile is not fully complete, which limits match confidence");
  }
  if (isExpired) {
    informationGaps.push("this opportunity's deadline has already passed");
  }

  // ── Rationale ──
  const fitBits = [...eligibility.reasons, ...relevanceReasons];
  const cautionBits: string[] = [];
  if (informationGaps.length) cautionBits.push(`missing: ${informationGaps.join("; ")}`);
  if (eligibility.hardMismatch && eligibility.couldBeVendorPartner) {
    cautionBits.push("may still be viable as a paid vendor/partner to an eligible applicant");
  }

  const fitRationale =
    (isExpired ? "This opportunity is closed (deadline passed). " : "") +
    (fitBits.length ? `Matched because ${fitBits.join("; ")}. ` : "Limited positive signals from available data. ") +
    (cautionBits.length ? `Caution: ${cautionBits.join("; ")}. ` : "") +
    "Verify current status and eligibility against the official source before acting.";

  return {
    matchScore,
    scoreConfidence,
    canApplyDirectly: eligibility.canApplyDirectly,
    couldBeVendorPartner: eligibility.couldBeVendorPartner,
    eligibilityStatus: eligibility.status,
    fitRationale: fitRationale.trim(),
    informationGaps: Array.from(new Set(informationGaps)),
    isExpired,
  };
}
