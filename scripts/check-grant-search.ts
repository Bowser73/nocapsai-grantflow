import { queryRelevance } from "@/lib/search/query-relevance";
import { isolatePreviewAuth, localLoginDestination } from "@/lib/preview-auth";
import assert from "node:assert/strict";
import { searchTerms, librarySearchWhere, applicantFilterForOrg, isApplicantFilter } from "@/lib/search/query";
import { parseSearchResponse, parseDeadline, mapOpportunity, searchGrantsGov } from "@/lib/search/grants-gov";
import { opportunityChecks } from "@/lib/search/fit-checks";
import { profileRelevance } from "@/lib/search/profile-relevance";
import { scoutTopics } from "@/lib/search/scout-topics";

const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, fn: () => void | Promise<void>) => tests.push([name, fn]);
const hit = { id: "12345", title: "Youth and community outreach", agencyName: "Example agency", oppStatus: "posted", closeDate: "12/31/2026" };
const envelope = (data: unknown) => ({ errorcode: 0, data });
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const detail = (id = 12345) => ({ id, synopsis: { synopsisDesc: "<p>Real source description</p>", awardFloor: "0", awardCeiling: "50000", applicantTypes: [{ id: "12", description: "Nonprofits with 501(c)(3) status" }], fundingActivityCategories: [{ description: "Community Development" }] } });

test("Example business profile separates technology leads from unrelated clinical awards", () => {
  const org = { name: "Example business", orgType: "SMALL_BUSINESS", missionStatement: "AI readiness and workflow automation", programsServices: "Website and software development for rural Indiana organizations" };
  const base = { ...mapOpportunity(hit), detailsAvailable: true };
  assert.equal(profileRelevance({ ...base, title: "Clinical vision research", description: "Uses artificial intelligence and technology" }, org).rank, 0);
  assert.equal(profileRelevance({ ...base, title: "Artificial intelligence commercialization", description: "Small business research" }, org).rank, 2);
  assert.equal(profileRelevance({ ...base, title: "Community sports", description: "Youth recreation" }, org).rank, 0);
  assert.equal(profileRelevance({ ...base, title: "Chemical Process Systems", category: "Science and Technology and other Research and Development", description: "Uses artificial intelligence" }, org).rank, 0);
  assert.equal(profileRelevance({ ...base, title: "AI business innovation", description: "Small business technology services" }, org).rank, 2);
  assert.deepEqual(scoutTopics(org), ["artificial intelligence", "technology"]);
});

test("Search connection is separate from profile capacity and preserves unknown results", () => {
 const item = {...mapOpportunity(hit),title:"Energy technologies research",description:"Energy systems",detailsAvailable:true};
 assert.equal(queryRelevance(item,"technology").rank,3);
 assert.equal(profileRelevance({...item,category:"Research and Development"},{name:"Business",orgType:"SMALL_BUSINESS",missionStatement:"technology services"}).rank,0);
 assert.equal(queryRelevance({...item,title:"Classroom education"},"education").rank,3);
 assert.equal(queryRelevance({...item,title:"Other program",description:"Technology is mentioned"},"technology").rank,1);
 assert.equal(queryRelevance(item,"nutrition").rank,0);
});

test("Preview authentication cannot inherit production URL overrides", () => {
  const env = { VERCEL_ENV: "preview", AUTH_URL: "https://production.example", NEXTAUTH_URL: "https://production.example" };
  isolatePreviewAuth(env);
  assert.equal(env.AUTH_URL, undefined);
  assert.equal(env.NEXTAUTH_URL, undefined);
  for (const VERCEL_ENV of ["production", undefined]) {
    const unchanged = { VERCEL_ENV, AUTH_URL: "https://production.example" };
    isolatePreviewAuth(unchanged);
    assert.equal(unchanged.AUTH_URL, "https://production.example");
  }
  for (const value of ["https://production.example/search", "//production.example", "/\\production.example", "javascript:alert(1)"]) assert.equal(localLoginDestination(value), "/dashboard");
  assert.equal(localLoginDestination("/search?q=technology"), "/search?q=technology");
});

test("Funder uses agency record rather than synopsis contact name", () => {
  const mapped = mapOpportunity(hit, { ...detail(), agencyDetails: { agencyName: "Office of Science" }, synopsis: { ...detail().synopsis, agencyName: "Example grants specialist" } });
  assert.equal(mapped.funder, "Office of Science");
});

// Demonstrate the original bug against a relevant record, then exercise the actual new Prisma predicate.
test("Suggested sentence finds relevant saved record across fields", () => {
  const q = "Find opioid awareness grants in Indiana";
  const row = { title: "Community opioid prevention", description: "Awareness services", funder: "Indiana foundation", category: "Health", focusAreas: [] as string[] };
  assert.equal(Object.values(row).some(value => typeof value === "string" && value.includes(q)), false);
  const where = librarySearchWhere(q);
  assert.equal(where.isActive, true);
  const matches = (where.OR as Record<string, any>[]).some(clause => Object.entries(clause).some(([field, condition]) => {
    const value = row[field as keyof typeof row];
    return typeof value === "string" ? value.toLowerCase().includes(condition.contains) : value.includes(condition.has);
  }));
  assert.ok(matches);
});
test("Queries normalize casing, filler and duplicate keywords", () => {
  assert.deepEqual(searchTerms("Please find OPioid grants for me, opioid"), ["opioid"]);
  assert.equal(searchTerms("a ".repeat(1000)).length, 0);
  assert.equal(searchTerms(Array.from({ length: 50 }, (_, i) => `topic${i}`).join(" ")).length, 16);
});
test("Applicant filters respect nonprofit and business distinctions", () => {
  assert.equal(applicantFilterForOrg("SMALL_BUSINESS"), "business");
  assert.equal(applicantFilterForOrg("NONPROFIT_501C3"), "nonprofit");
  assert.equal(applicantFilterForOrg("NONPROFIT_OTHER"), "otherNonprofit");
  assert.equal(applicantFilterForOrg("TRIBAL"), "all");
  assert.equal(isApplicantFilter("__proto__"), false);
});
test("Malformed, errored and incomplete provider responses cannot masquerade as zero results", () => {
  for (const body of [{}, { errorcode: 42, data: { hitCount: 0, oppHits: [] } }, envelope({}), envelope({ hitCount: 5, oppHits: [] }), envelope({ hitCount: 1, oppHits: [hit], errorMsgs: ["failed"] }), envelope({ hitCount: -1, oppHits: [] }), envelope({ hitCount: 1, oppHits: [{ ...hit, id: "invalid/url" }] }), envelope({ hitCount: 1, oppHits: [{ ...hit, oppStatus: "closed" }] })]) {
    assert.throws(() => parseSearchResponse(body));
  }
  assert.equal(parseSearchResponse(envelope({ hitCount: 0, oppHits: [] })).total, 0);
});
test("Missing facts remain unknown; zero awards and valid calendar dates are preserved", () => {
  const minimal = mapOpportunity(hit);
  assert.equal(minimal.detailsAvailable, false);
  assert.equal(minimal.awardMax, null);
  assert.deepEqual(minimal.eligibility, []);
  const full = mapOpportunity(hit, detail());
  assert.equal(full.awardMin, 0);
  assert.equal(full.awardMax, 50000);
  assert.equal(full.description, "Real source description");
  assert.equal(full.deadline, "2026-12-31");
  assert.equal(parseDeadline("02/30/2026"), null);
  assert.equal(parseDeadline("02/29/2024"), "2024-02-29");
  assert.equal(parseDeadline(""), null);
});
test("Live results survive even when titles do not contain the original query", async () => {
  const calls: { url: string; body: any }[] = [];
  const mock: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return response(envelope(String(url).endsWith("search2") ? { hitCount: 1, oppHits: [hit] } : detail()));
  };
  const result = await searchGrantsGov("Find opioid awareness grants in Indiana", "nonprofit", 0, mock);
  assert.equal(result.opportunities.length, 1);
  assert.equal(result.opportunities[0].title, hit.title);
  assert.equal(calls[0].url, "https://api.grants.gov/v1/api/search2");
  assert.equal(calls[0].body.eligibilities, "12|99");
  assert.equal(calls[0].body.oppStatuses, "posted|forecasted");
  assert.equal(result.nextOffset, null);
});
test("Partial detail outages preserve usable search results with a warning", async () => {
  const mock: typeof fetch = async url => String(url).endsWith("search2") ? response(envelope({ hitCount: 1, oppHits: [hit] })) : response({}, 503);
  const result = await searchGrantsGov("youth", "all", 0, mock);
  assert.equal(result.opportunities.length, 1);
  assert.equal(result.opportunities[0].detailsAvailable, false);
  assert.equal(result.warnings.length, 1);
});
test("Wrong opportunity details cannot be attached to another result", async () => {
  const mock: typeof fetch = async url => response(envelope(String(url).endsWith("search2") ? { hitCount: 1, oppHits: [hit] } : detail(999)));
  const result = await searchGrantsGov("youth", "all", 0, mock);
  assert.equal(result.opportunities[0].awardMax, null);
  assert.equal(result.warnings.length, 1);
});
test("Provider HTTP errors and network timeouts produce errors, not empty successful results", async () => {
  for (const mock of [async () => response({}, 503), async () => { throw new Error("timeout"); }, async () => new Response("not json")]) {
    await assert.rejects(searchGrantsGov("youth", "all", 0, mock as typeof fetch));
  }
});
test("Pagination uses source offset and applicant filter consistently", async () => {
  const mock: typeof fetch = async (url, init) => {
    if (String(url).endsWith("search2")) {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.startRecordNum, 20);
      assert.equal(body.eligibilities, "22|23|99");
      return response(envelope({ hitCount: 42, oppHits: [{ ...hit, oppStatus: "forecasted" }] }));
    }
    return response(envelope(detail()));
  };
  const result = await searchGrantsGov("technology", "business", 20, mock);
  assert.equal(result.nextOffset, 21);
  assert.equal(result.opportunities[0].status, "forecasted");
});
test("Scout topics follow the actual profile without leaking the other organization's topics", () => {
  const nonprofit = scoutTopics({ name: "Community nonprofit", orgType: "NONPROFIT_501C3", missionStatement: "Suicide prevention, mental health and youth outreach" });
  const business = scoutTopics({ name: "Software business", orgType: "SMALL_BUSINESS", missionStatement: "AI software and automation" });
  assert.deepEqual(nonprofit, ["suicide prevention", "mental health", "youth development"]);
  assert.deepEqual(business, ["artificial intelligence", "technology"]);
});

test("Complex research awards carry warnings without inventing eligibility decisions", () => {
  const trial = mapOpportunity({ ...hit, title: "Research Centers (RM1 Clinical Trial Required)" }, detail());
  assert.equal(opportunityChecks(trial).length, 2);
  const noTrial = mapOpportunity({ ...hit, title: "Outreach (Clinical Trial Not Allowed)" }, detail());
  assert.deepEqual(opportunityChecks(noTrial), []);
  const forecast = mapOpportunity({ ...hit, title: "SBIR innovation", oppStatus: "forecasted" });
  assert.equal(opportunityChecks(forecast).length, 3);
});

async function main() {
  for (const [name, fn] of tests) { await fn(); console.log(`PASS ${name}`); }
  console.log(`${tests.length} search regression checks passed; no production database or paid API used.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
