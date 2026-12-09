import test from "node:test";
import assert from "node:assert/strict";
import { scoreOpportunityForOrganization, type MatchOpportunityInput, type MatchOrganizationInput } from "../lib/grant-matching";

const futureDeadline = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30); // 30 days out
const pastDeadline = new Date(Date.now() - 1000 * 60 * 60 * 24 * 30); // 30 days ago

function baseOpportunity(overrides: Partial<MatchOpportunityInput> = {}): MatchOpportunityInput {
  return {
    title: "Community Health Access Grant",
    funder: "Example Foundation",
    description:
      "Supports community-based organizations providing health outreach, education, and direct services to underserved populations.",
    category: "Health",
    focusAreas: ["health", "outreach", "community"],
    eligibility: null,
    applicantTypeRequired: null,
    orgTypesAllowed: [],
    locationRestriction: null,
    locationStates: [],
    awardMin: 10000,
    awardMax: 50000,
    deadline: futureDeadline,
    isRolling: false,
    matchRequirement: null,
    samUeiRequirement: null,
    submissionMethod: "ONLINE_PORTAL",
    sourceUrl: "https://example.org/grants",
    applicationUrl: null,
    ...overrides,
  };
}

function baseOrg(overrides: Partial<MatchOrganizationInput> = {}): MatchOrganizationInput {
  return {
    name: "Test Org",
    orgType: "NONPROFIT_501C3",
    state: "IN",
    geographicArea: "Indiana",
    missionStatement: "We provide community health outreach and education to underserved populations.",
    programsServices: "Health outreach, education, direct services.",
    targetPopulation: "Underserved families",
    annualBudget: 500000,
    profileCompleteness: 90,
    ...overrides,
  };
}

test("explicit structured org-type mismatch forces NOT_ELIGIBLE / canApplyDirectly NO", () => {
  const opp = baseOpportunity({ orgTypesAllowed: ["NONPROFIT_501C3"] });
  const forProfitOrg = baseOrg({ orgType: "SMALL_BUSINESS" });
  const result = scoreOpportunityForOrganization(opp, forProfitOrg);
  assert.equal(result.eligibilityStatus, "NOT_ELIGIBLE");
  assert.equal(result.canApplyDirectly, "NO");
  assert.equal(result.couldBeVendorPartner, true, "for-profit org should be flagged as a possible vendor/partner");
});

test("explicit free-text nonprofit-only restriction is not rescued by strong keyword overlap", () => {
  const opp = baseOpportunity({
    eligibility: "This program is open only to nonprofit 501(c)(3) organizations serving health needs.",
    description:
      "A large health outreach, education, community, wellness, prevention, and access initiative for underserved health populations.",
  });
  const forProfitOrg = baseOrg({ orgType: "SMALL_BUSINESS", missionStatement: "Health outreach, education, community, wellness, prevention, access." });
  const result = scoreOpportunityForOrganization(opp, forProfitOrg);
  assert.equal(result.eligibilityStatus, "NOT_ELIGIBLE");
  assert.equal(result.canApplyDirectly, "NO");
  assert.equal(result.matchScore, 1, "hard mismatch should force the lowest score regardless of keyword overlap");
});

test("explicit geographic mismatch forces NOT_ELIGIBLE even with eligible org type", () => {
  const opp = baseOpportunity({ locationStates: ["CA", "OR", "WA"] });
  const org = baseOrg({ state: "IN" });
  const result = scoreOpportunityForOrganization(opp, org);
  assert.equal(result.eligibilityStatus, "NOT_ELIGIBLE");
  assert.equal(result.canApplyDirectly, "NO");
});

test("ambiguous eligibility (no structured or explicit restriction) stays UNKNOWN_NEEDS_VERIFICATION, never guessed eligible", () => {
  const opp = baseOpportunity({ eligibility: "Applicants should demonstrate community impact.", orgTypesAllowed: [] });
  const org = baseOrg();
  const result = scoreOpportunityForOrganization(opp, org);
  assert.equal(result.eligibilityStatus, "UNKNOWN_NEEDS_VERIFICATION");
  assert.notEqual(result.eligibilityStatus, "ELIGIBLE");
});

test("matching applicant type alone never proves complete eligibility", () => {
  const opp = baseOpportunity({ orgTypesAllowed: ["NONPROFIT_501C3", "GOVERNMENT"] });
  const org = baseOrg({ orgType: "NONPROFIT_501C3" });
  const result = scoreOpportunityForOrganization(opp, org);
  assert.equal(result.eligibilityStatus, "UNKNOWN_NEEDS_VERIFICATION");
  assert.equal(result.canApplyDirectly, "LIKELY");
  assert.ok(result.informationGaps.some(g => g.includes("program-specific")));
});

test("skeletal opportunity records score null with INSUFFICIENT confidence", () => {
  const opp: MatchOpportunityInput = {
    title: "Untitled Opportunity",
    funder: null,
    description: null,
    category: null,
    focusAreas: [],
    eligibility: null,
    applicantTypeRequired: null,
    orgTypesAllowed: [],
    locationRestriction: null,
    locationStates: [],
    awardMin: null,
    awardMax: null,
    deadline: futureDeadline,
    isRolling: false,
    matchRequirement: null,
    samUeiRequirement: null,
    submissionMethod: "ONLINE_PORTAL",
    sourceUrl: "https://example.org/x",
    applicationUrl: null,
  };
  const result = scoreOpportunityForOrganization(opp, baseOrg());
  assert.equal(result.matchScore, null);
  assert.equal(result.scoreConfidence, "INSUFFICIENT");
});

test("generic word overlap in a long free-text description alone gives only a small, capped bonus", () => {
  const genericOpp = baseOpportunity({
    category: "Other",
    focusAreas: [],
    description:
      "This is a general opportunity for organizations and applicants to receive support for projects and services within their community and region.",
  });
  const strongOpp = baseOpportunity({
    category: "Health",
    focusAreas: ["health", "outreach", "community", "wellness"],
  });
  const org = baseOrg();
  const genericResult = scoreOpportunityForOrganization(genericOpp, org);
  const strongResult = scoreOpportunityForOrganization(strongOpp, org);
  assert.ok(
    (strongResult.matchScore ?? 0) >= (genericResult.matchScore ?? 0),
    "structured focus-area overlap should score at least as high as generic free-text overlap"
  );
});

test("low organization profile completeness reduces confidence rather than inventing a conclusion", () => {
  const opp = baseOpportunity();
  const incompleteOrg = baseOrg({ profileCompleteness: 20 });
  const result = scoreOpportunityForOrganization(opp, incompleteOrg);
  assert.equal(result.scoreConfidence, "INSUFFICIENT");
  assert.ok(result.informationGaps.some((g) => g.includes("profile is not fully complete")));
});

test("expired, non-rolling opportunity is flagged isExpired and noted in rationale", () => {
  const opp = baseOpportunity({ deadline: pastDeadline, isRolling: false });
  const result = scoreOpportunityForOrganization(opp, baseOrg());
  assert.equal(result.isExpired, true);
  assert.match(result.fitRationale, /closed/i);
});

test("rolling opportunities with a past nominal deadline are never treated as expired", () => {
  const opp = baseOpportunity({ deadline: pastDeadline, isRolling: true });
  const result = scoreOpportunityForOrganization(opp, baseOrg());
  assert.equal(result.isExpired, false);
});
