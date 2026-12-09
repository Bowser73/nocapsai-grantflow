/** Public read-only Grants.gov API. No AI calls, credentials or database access. */
import { APPLICANT_FILTERS, type ApplicantFilter, searchTerms } from "./query";

export const PAGE_SIZE = 20;
export class GrantSearchError extends Error {}
type Json = Record<string, unknown>;
const record = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => typeof value === "string" ? value : "";
export interface LiveOpportunity {
  externalId: string;
  title: string;
  funder: string;
  description: string;
  sourceUrl: string;
  status: "posted" | "forecasted";
  deadline: string | null;
  awardMin: number | null;
  awardMax: number | null;
  eligibility: string[];
  category: string;
  detailsAvailable: boolean;
}
export interface LiveSearchResult {
  opportunities: LiveOpportunity[];
  totalFound: number;
  searchedQuery: string;
  originalQuery: string;
  applicant: ApplicantFilter;
  checkedAt: string;
  nextOffset: number | null;
  warnings: string[];
}

export function unwrapResponse(value: unknown): Json {
  if (!record(value) || value.errorcode !== 0 || !record(value.data)) {
    throw new GrantSearchError("Grants.gov returned an unsuccessful or unrecognized response. Please retry shortly.");
  }
  if (Array.isArray(value.data.errorMsgs) && value.data.errorMsgs.length) {
    throw new GrantSearchError("Grants.gov could not complete this search. Please retry shortly.");
  }
  return value.data;
}
export function parseSearchResponse(value: unknown) {
  const data = unwrapResponse(value);
  if (!Number.isInteger(data.hitCount) || Number(data.hitCount) < 0 || !Array.isArray(data.oppHits) ||
      (Number(data.hitCount) > 0 && data.oppHits.length === 0)) {
    throw new GrantSearchError("Grants.gov returned incomplete search data. Please retry rather than treating this as zero matches.");
  }
  if (data.oppHits.length > PAGE_SIZE) throw new GrantSearchError("Grants.gov returned too many results for this page. Please retry shortly.");
  const hits = data.oppHits.map((hit: unknown) => {
    if (!record(hit) || !/^\d+$/.test(String(hit.id)) || !text(hit.title) ||
        !["posted", "forecasted"].includes(text(hit.oppStatus))) {
      throw new GrantSearchError("Grants.gov returned an unexpected opportunity format. Please retry shortly.");
    }
    return hit;
  });
  return { hits, total: Number(data.hitCount) };
}

function money(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export function parseDeadline(value: unknown): string | null {
  const match = text(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, month, day, year] = match;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}
function labels(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(record).map(x => text(x.description)).filter(Boolean) : [];
}
function plainText(value: unknown): string {
  return text(value).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
export function mapOpportunity(hit: Json, detail?: Json): LiveOpportunity {
  const synopsis = detail && (record(detail.synopsis) ? detail.synopsis : record(detail.forecast) ? detail.forecast : undefined);
  return {
    externalId: String(hit.id), title: text(hit.title),
    funder: text(synopsis?.agencyName) || (record(detail?.agencyDetails) ? text(detail.agencyDetails.agencyName) : "") || text(hit.agencyName) || "Federal agency — verify at source",
    description: plainText(synopsis?.synopsisDesc) || "Description unavailable. Read the official announcement before deciding whether to apply.",
    sourceUrl: `https://www.grants.gov/search-results-detail/${String(hit.id)}`,
    status: hit.oppStatus as LiveOpportunity["status"],
    deadline: parseDeadline(hit.closeDate),
    awardMin: money(synopsis?.awardFloor), awardMax: money(synopsis?.awardCeiling),
    eligibility: labels(synopsis?.applicantTypes),
    category: labels(synopsis?.fundingActivityCategories).join(", ") || "Federal funding",
    detailsAvailable: !!synopsis,
  };
}

async function post(endpoint: string, body: Json, fetcher: typeof fetch): Promise<unknown> {
  try {
    const response = await fetcher(`https://api.grants.gov/v1/api/${endpoint}`, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(endpoint === "search2" ? 12000 : 5000),
      cache: "no-store",
    });
    if (!response.ok) throw new GrantSearchError(`Grants.gov is unavailable (HTTP ${response.status}). Please retry shortly.`);
    return await response.json();
  } catch (error) {
    if (error instanceof GrantSearchError) throw error;
    throw new GrantSearchError("Unable to read Grants.gov right now. Please retry shortly; this is not a zero-match result.");
  }
}

export async function searchGrantsGov(
  query: string, applicant: ApplicantFilter = "all", offset = 0, fetcher: typeof fetch = fetch,
): Promise<LiveSearchResult> {
  const searchedQuery = searchTerms(query).join(" ");
  if (!searchedQuery) throw new GrantSearchError("Enter a topic such as opioid, mental health, youth sports, or technology.");
  const { hits, total } = parseSearchResponse(await post("search2", {
    keyword: searchedQuery, oppStatuses: "posted|forecasted", rows: PAGE_SIZE,
    startRecordNum: offset, eligibilities: APPLICANT_FILTERS[applicant].codes,
  }, fetcher));
  // At most five detail requests at once, and only for this page.
  const opportunities: LiveOpportunity[] = [];
  let incomplete = 0;
  for (let i = 0; i < hits.length; i += 5) {
    opportunities.push(...await Promise.all(hits.slice(i, i + 5).map(async hit => {
      let detail: Json | undefined;
      try {
        detail = unwrapResponse(await post("fetchOpportunity", { opportunityId: Number(hit.id) }, fetcher));
        if (String(detail.id) !== String(hit.id)) throw new GrantSearchError("Opportunity detail ID mismatch");
      } catch { detail = undefined; }
      const result = mapOpportunity(hit, detail);
      if (!result.detailsAvailable) incomplete++;
      return result;
    })));
  }
  return {
    opportunities, totalFound: total, originalQuery: query, searchedQuery, applicant,
    checkedAt: new Date().toISOString(),
    nextOffset: offset + hits.length < total && hits.length > 0 ? offset + hits.length : null,
    warnings: incomplete ? [`Details could not be retrieved for ${incomplete} result(s). Their official links remain available; unknown amounts and eligibility are not estimates.`] : [],
  };
}
