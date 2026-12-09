/** Public Grants.gov search + detail retrieval. No database or credentials. */
import type { OrgType } from "@prisma/client";

type Json = Record<string, unknown>;
const obj = (v: unknown): v is Json =>
  !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const clean = (v: unknown) =>
  str(v)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
export const PAGE_SIZE = 25;
export const APPLICANT_CODES: Record<string, string[]> = {
  NONPROFIT_501C3: ["12"],
  NONPROFIT_501C4: ["13"],
  NONPROFIT_OTHER: ["13"],
  SMALL_BUSINESS: ["22", "23"],
  SCHOOL_K12: ["05"],
  HIGHER_EDUCATION: ["06", "20"],
  GOVERNMENT: ["00", "01", "02", "04"],
  TRIBAL: ["07", "11"],
  INDIVIDUAL: ["21"],
};
const ORG_TYPES_BY_CODE: Record<string, OrgType[]> = {
  "00": ["GOVERNMENT"],
  "01": ["GOVERNMENT"],
  "02": ["GOVERNMENT"],
  "04": ["GOVERNMENT"],
  "05": ["SCHOOL_K12"],
  "06": ["HIGHER_EDUCATION"],
  "20": ["HIGHER_EDUCATION"],
  "07": ["TRIBAL"],
  "11": ["TRIBAL"],
  "12": ["NONPROFIT_501C3"],
  "13": ["NONPROFIT_OTHER", "NONPROFIT_501C4"],
  "21": ["INDIVIDUAL"],
  "22": ["SMALL_BUSINESS"],
  "23": ["SMALL_BUSINESS"],
};
export function dateOnly(v: unknown): Date | null {
  const m = str(v).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[1]}-${m[2]}`;
  const date = new Date(`${iso}T23:59:59.999Z`);
  return Number.isFinite(date.valueOf()) &&
    date.toISOString().slice(0, 10) === iso
    ? date
    : null;
}
const amount = (v: unknown) =>
  v === null || v === undefined || v === ""
    ? null
    : Number.isFinite(Number(v)) && Number(v) >= 0
      ? Number(v)
      : null;
function unwrap(v: unknown): Json {
  if (!obj(v) || v.errorcode !== 0 || !obj(v.data))
    throw new Error(
      "Grants.gov returned an invalid response; this is not a zero-result search.",
    );
  if (
    [v.data.errorMsgs, v.data.errorMessages].some(
      (a) => Array.isArray(a) && a.length,
    )
  )
    throw new Error("Grants.gov reported an upstream error.");
  return v.data;
}
async function post(
  endpoint: string,
  body: Json,
  fetcher: typeof fetch,
): Promise<Json> {
  const r = await fetcher(`https://api.grants.gov/v1/api/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(endpoint === "search2" ? 10000 : 5000),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`Grants.gov request failed (HTTP ${r.status}).`);
  return unwrap(await r.json());
}
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(obj) : []);
const names = (v: unknown) =>
  list(v)
    .map((x) => clean(x.description))
    .filter(Boolean);
export function mapFederalRecord(hit: Json, detail?: Json, now = new Date()) {
  const synopsis = obj(detail?.synopsis)
    ? detail.synopsis
    : obj(detail?.forecast)
      ? detail.forecast
      : undefined;
  const detailsRetrieved = !!synopsis;
  const warnings: string[] = [];
  if (!detailsRetrieved)
    warnings.push(
      "Official opportunity details could not be retrieved; retry enrichment before treating this as a recommendation.",
    );
  const description = clean(synopsis?.synopsisDesc);
  const funder =
    (obj(detail?.agencyDetails)
      ? clean(detail.agencyDetails.agencyName)
      : "") ||
    (obj(synopsis?.agencyDetails)
      ? clean(synopsis.agencyDetails.agencyName)
      : "") ||
    clean(hit.agencyName);
  const focusAreas = names(synopsis?.fundingActivityCategories);
  const applicantNames = names(synopsis?.applicantTypes);
  const codes = list(synopsis?.applicantTypes).map((x) => String(x.id));
  // Never turn unrestricted, other, or unrecognized categories into a restrictive partial list.
  const orgTypesAllowed =
    codes.length && codes.every((c) => ORG_TYPES_BY_CODE[c])
      ? [...new Set(codes.flatMap((c) => ORG_TYPES_BY_CODE[c]))]
      : [];
  const eligibility =
    [applicantNames.join("; "), clean(synopsis?.applicantEligibilityDesc)]
      .filter(Boolean)
      .join(". ") || null;
  const deadline = dateOnly(hit.closeDate);
  if (!description) warnings.push("Official program description is missing.");
  if (!funder) warnings.push("Official funder name is missing.");
  if (!eligibility) warnings.push("Applicant eligibility is missing.");
  if (!deadline)
    warnings.push(
      "Deadline is not established; this does not imply rolling applications.",
    );
  return {
    detailsRetrieved,
    mapped: {
      externalId: String(hit.id),
      title: clean(hit.title),
      funder,
      description,
      category: focusAreas.join(", ") || "",
      focusAreas,
      eligibility,
      orgTypesAllowed,
      sourceUrl: `https://www.grants.gov/search-results-detail/${hit.id}`,
      originSource: "GRANTS_GOV" as const,
      deadline,
      awardMin: amount(synopsis?.awardFloor),
      awardMax: amount(synopsis?.awardCeiling),
      matchRequirement:
        typeof synopsis?.costSharing === "boolean"
          ? synopsis.costSharing
            ? "Cost sharing is required; verify the official terms."
            : "Source reports no cost-sharing requirement."
          : null,
      isActive:
        ["posted", "forecasted"].includes(str(hit.oppStatus)) &&
        (!deadline || deadline >= now),
      dataQuality: detailsRetrieved
        ? ("VERIFIED" as const)
        : ("UNCERTAIN" as const),
      verificationStatus: detailsRetrieved
        ? ("OFFICIAL_SOURCE_RETRIEVED" as const)
        : ("NEEDS_MANUAL_REVIEW" as const),
      extractionWarnings: warnings,
      lastVerified: detailsRetrieved ? now : null,
    },
  };
}
export type FederalRecord = ReturnType<typeof mapFederalRecord>;
/** A detail outage must not erase a previously retrieved full record. */
export function federalUpdate(record: FederalRecord) {
  const { externalId, originSource, ...mapped } = record.mapped;
  void externalId;
  void originSource;
  if (record.detailsRetrieved) return mapped;
  return {
    title: mapped.title,
    sourceUrl: mapped.sourceUrl,
    isActive: mapped.isActive,
    ...(mapped.deadline ? { deadline: mapped.deadline } : {}),
    dataQuality: mapped.dataQuality,
    verificationStatus: mapped.verificationStatus,
    extractionWarnings: [
      ...mapped.extractionWarnings,
      "Any existing detail fields are retained from an earlier retrieval and may be stale.",
    ],
  };
}
export async function retrieveFederalOpportunities(
  query: string,
  orgTypes: string[] = [],
  fetcher: typeof fetch = fetch,
  offset = 0,
) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset % PAGE_SIZE !== 0) throw new Error("Invalid search page.");
  // Empty queries remain supported for the existing scheduled broad discovery sweep.
  const codes = [...new Set(orgTypes.flatMap((t) => APPLICANT_CODES[t] ?? []))];
  if (codes.length) codes.push("99");
  const data = await post(
    "search2",
    {
      keyword: query.trim(),
      rows: PAGE_SIZE,
      startRecordNum: offset,
      oppStatuses: "posted",
      eligibilities: codes.join("|"),
    },
    fetcher,
  );
  if (
    !Number.isInteger(data.hitCount) ||
    Number(data.hitCount) < 0 ||
    !Array.isArray(data.oppHits) ||
    (Number(data.hitCount) > offset && !data.oppHits.length) ||
    data.oppHits.length > PAGE_SIZE
  )
    throw new Error("Grants.gov returned incomplete search data.");
  const hits = data.oppHits as unknown[];
  if (
    hits.some(
      (h) =>
        !obj(h) ||
        !/^\d+$/.test(String(h.id)) ||
        !str(h.title) ||
        !["posted", "forecasted"].includes(str(h.oppStatus)),
    )
  )
    throw new Error("Grants.gov returned an invalid opportunity record.");
  const records: FederalRecord[] = [];
  for (let i = 0; i < hits.length; i += 5) {
    records.push(
      ...(await Promise.all(
        (hits.slice(i, i + 5) as Json[]).map(async (hit) => {
          let detail: Json | undefined;
          try {
            detail = await post(
              "fetchOpportunity",
              { opportunityId: Number(hit.id) },
              fetcher,
            );
            if (String(detail.id) !== String(hit.id)) detail = undefined;
          } catch {
            detail = undefined;
          }
          return mapFederalRecord(hit, detail);
        }),
      )),
    );
  }
  return { records, totalFound: Number(data.hitCount) };
}
