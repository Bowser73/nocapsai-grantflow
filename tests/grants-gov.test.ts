import test from "node:test";
import assert from "node:assert/strict";
import {
  retrieveFederalOpportunities,
  mapFederalRecord,
  federalUpdate,
  dateOnly,
} from "../lib/funding-sources/grants-gov";

const hit = {
  id: "123",
  title: "Community school education",
  oppStatus: "posted",
  closeDate: "12/31/2027",
};
const detail = {
  id: 123,
  agencyDetails: { agencyName: "Department of Education" },
  synopsis: {
    synopsisDesc:
      "<p>Support for community schools to provide education and improve access to learning resources for students.</p>",
    awardFloor: "0",
    awardCeiling: "50000",
    costSharing: false,
    applicantTypes: [{ id: "05", description: "Independent school districts" }],
    fundingActivityCategories: [{ id: "ED", description: "Education" }],
    applicantEligibilityDesc:
      "Public school districts serving eligible communities.",
  },
};
const response = (data: unknown) =>
  new Response(JSON.stringify({ errorcode: 0, data }), { status: 200 });
function mockFetch(
  overrides: { failDetail?: boolean; wrongId?: boolean; search?: unknown } = {},
) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    if (String(url).endsWith("/search2"))
      return response(overrides.search ?? { hitCount: 1, oppHits: [hit] });
    if (overrides.failDetail)
      return new Response("Unavailable", { status: 503 });
    return response({ ...detail, id: overrides.wrongId ? 456 : 123 });
  };
  return { calls, fetcher };
}
test("search preserves topic and fetches official details using documented applicant filter", async () => {
  const { calls, fetcher } = mockFetch();
  const result = await retrieveFederalOpportunities(
    "AI for community schools",
    ["SCHOOL_K12"],
    fetcher,
  );
  assert.equal(calls[0].body.keyword, "AI for community schools");
  assert.equal(calls[0].body.eligibilities, "05|99");
  assert.equal(calls[0].body.applicantTypes, undefined);
  assert.equal(calls[1].body.opportunityId, 123);
  assert.equal(result.totalFound, 1);
  const row = result.records[0].mapped;
  assert.equal(result.records[0].detailsRetrieved, true);
  assert.ok(row.description.startsWith("Support for community schools"));
  assert.deepEqual(row.focusAreas, ["Education"]);
  assert.deepEqual(row.orgTypesAllowed, ["SCHOOL_K12"]);
  assert.equal(row.funder, "Department of Education");
  assert.equal(row.awardMin, 0);
  assert.equal(row.awardMax, 50000);
  assert.equal(row.verificationStatus, "OFFICIAL_SOURCE_RETRIEVED");
  assert.ok(row.eligibility?.includes("Public school districts"));
});
test("explicit applicant choices do not get broadened by keywords", async () => {
  const { calls, fetcher } = mockFetch();
  await retrieveFederalOpportunities(
    "nonprofit technology business",
    ["NONPROFIT_501C3"],
    fetcher,
  );
  assert.equal(calls[0].body.eligibilities, "12|99");
});
test("detail outage preserves prior rich fields and flags incomplete retrieval", async () => {
  const { fetcher } = mockFetch({ failDetail: true });
  const { records } = await retrieveFederalOpportunities(
    "education",
    [],
    fetcher,
  );
  const row = records[0];
  assert.equal(row.detailsRetrieved, false);
  assert.equal(row.mapped.description, "");
  assert.equal(row.mapped.funder, "");
  assert.equal(row.mapped.lastVerified, null);
  const patch = federalUpdate(row);
  for (const key of [
    "description",
    "funder",
    "eligibility",
    "focusAreas",
    "orgTypesAllowed",
    "awardMax",
    "lastVerified",
  ])
    assert.equal(Object.hasOwn(patch, key), false, key);
  assert.equal(patch.verificationStatus, "NEEDS_MANUAL_REVIEW");
});
test("wrong opportunity detail ID cannot contaminate a record", async () => {
  const { fetcher } = mockFetch({ wrongId: true });
  const { records } = await retrieveFederalOpportunities(
    "education",
    [],
    fetcher,
  );
  assert.equal(records[0].detailsRetrieved, false);
  assert.equal(records[0].mapped.description, "");
});
test("successful enrichment updates fields omitted by the previous importer", () => {
  const patch = federalUpdate(mapFederalRecord(hit, detail));
  assert.deepEqual((patch as Record<string, unknown>).focusAreas, [
    "Education",
  ]);
  assert.ok((patch as Record<string, unknown>).eligibility);
  assert.deepEqual((patch as Record<string, unknown>).orgTypesAllowed, [
    "SCHOOL_K12",
  ]);
});
test("unrestricted or unknown eligibility does not become a restrictive partial list", () => {
  for (const code of ["99", "25", "future-code"]) {
    const row = mapFederalRecord(hit, {
      ...detail,
      synopsis: {
        ...detail.synopsis,
        applicantTypes: [
          ...detail.synopsis.applicantTypes,
          { id: code, description: "Other applicants" },
        ],
      },
    });
    assert.deepEqual(row.mapped.orgTypesAllowed, []);
  }
});
test("zero results is distinct from malformed upstream response", async () => {
  const zero = mockFetch({ search: { hitCount: 0, oppHits: [] } });
  assert.equal(
    (await retrieveFederalOpportunities("unusual topic", [], zero.fetcher))
      .totalFound,
    0,
  );
  assert.equal(zero.calls.length, 1);
  for (const search of [
    { hitCount: 5, oppHits: [] },
    { oppHits: [] },
    { hitCount: 1, oppHits: [{ ...hit, id: "not-an-id" }] },
  ]) {
    await assert.rejects(
      retrieveFederalOpportunities(
        "education",
        [],
        mockFetch({ search }).fetcher,
      ),
    );
  }
});
test("missing amount is not zero; dates are validated and expired listings are inactive", () => {
  const row = mapFederalRecord(
    { ...hit, closeDate: "01/01/2020" },
    { ...detail, synopsis: { ...detail.synopsis, awardCeiling: null } },
    new Date("2026-12-09"),
  );
  assert.equal(row.mapped.awardMax, null);
  assert.equal(row.mapped.isActive, false);
  assert.equal(dateOnly("02/30/2027"), null);
  assert.equal(dateOnly(""), null);
});
test("scheduled broad discovery remains supported without adding a made-up topic", async () => {
  const { calls, fetcher } = mockFetch();
  await retrieveFederalOpportunities("", [], fetcher);
  assert.equal(calls[0].body.keyword, "");
});

test('education-focused programs rank above incidental education mentions',async()=>{
 const {topicRelevance}=await import('../lib/search/relevance');
 const direct={title:'Community education grants',category:'Education',description:'Support schools and educational programs.'};
 const incidental={title:'Cognitive neuroscience',category:'Science and Technology',description:'Research neural mechanisms. '.repeat(60)+'Broader impacts include education.'};
 assert.ok(topicRelevance(direct,'education').score>topicRelevance(incidental,'education').score);
 assert.match(topicRelevance(incidental,'education').reason,/incidental/);
 assert.ok(topicRelevance({title:'AI research',description:'',category:''},'AI').score>0);
});

test("pagination requests later source results without changing topic or applicant", async () => {
  const {calls, fetcher} = mockFetch();
  await retrieveFederalOpportunities("education", ["SCHOOL_K12"], fetcher, 25);
  assert.equal(calls[0].body.startRecordNum, 25);
  assert.equal(calls[0].body.keyword, "education");
  assert.equal(calls[0].body.eligibilities, "05|99");
  await assert.rejects(retrieveFederalOpportunities("education", [], fetcher, -25), /Invalid search page/);
  await assert.rejects(retrieveFederalOpportunities("education", [], fetcher, 1), /Invalid search page/);
});
test("source counts shrinking between pages produce an empty page, not an upstream failure", async () => {
  const {fetcher} = mockFetch({search:{hitCount:20,oppHits:[]}});
  const result = await retrieveFederalOpportunities("education", [], fetcher, 25);
  assert.equal(result.records.length,0);
  assert.equal(result.totalFound,20);
});
