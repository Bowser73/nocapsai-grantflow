import test from "node:test";
import assert from "node:assert/strict";
import {
  extractOpportunityFromHtml,
  normalizeDuplicateKey,
  normalizeOfficialUrl,
  ImportValidationError,
} from "../lib/opportunity-import";
import { evaluateOpportunity } from "../lib/opportunity-evaluation";

test("official URL validation requires public HTTPS URLs", () => {
  assert.equal(normalizeOfficialUrl("https://example.org/grants").toString(), "https://example.org/grants");

  assert.throws(
    () => normalizeOfficialUrl("http://example.org/grants"),
    ImportValidationError
  );
  assert.throws(
    () => normalizeOfficialUrl("https://localhost/grants"),
    ImportValidationError
  );
  assert.throws(
    () => normalizeOfficialUrl("https://192.168.1.10/grants"),
    ImportValidationError
  );
});

test("HTML extraction marks missing source facts without inventing them", () => {
  const draft = extractOpportunityFromHtml(
    `
      <html>
        <head><title>Community Grants</title><meta name="description" content="Funds local nonprofit outreach."></head>
        <body>
          <h1>Community Grants Program</h1>
          <p>Eligible applicants: 501(c)(3) nonprofits serving Shelby County.</p>
          <p>Awards up to $10,000.</p>
        </body>
      </html>
    `,
    "https://foundation.example.org/grants"
  );

  assert.equal(draft.title, "Community Grants Program");
  assert.equal(draft.funder, "foundation.example.org");
  assert.equal(draft.fundingMax, 10_000);
  assert.equal(draft.officialApplicationUrl, "Not stated on retrieved source");
  assert.ok(draft.extractionWarnings.includes("Official application URL was not clearly stated."));
  assert.equal(draft.verificationStatus, "OFFICIAL_SOURCE_RETRIEVED");
});

test("duplicate keys normalize titles and URLs for comparison", () => {
  assert.equal(
    normalizeDuplicateKey("https://www.Example.org/grants///"),
    normalizeDuplicateKey("www.example.org/grants")
  );
  assert.equal(
    normalizeDuplicateKey("Wortman Family Foundation Opportunity"),
    "wortman family foundation opportunity"
  );
});

test("AI fit analysis stays provisional when official facts are missing", () => {
  const evaluation = evaluateOpportunity(
    {
      title: "Mental health outreach grant",
      funder: "Example Foundation",
      sourceUrl: "https://example.org/grants",
      description: "Not stated on retrieved source",
      eligibility: null,
      requiredDocuments: [],
    },
    {
      name: "Twizted Journeys Inc.",
      orgType: "NONPROFIT_501C3",
      missionStatement: "Suicide-prevention awareness and survivor support.",
      programsServices: "Community outreach, memorial outreach, youth and family resources, and veteran outreach.",
      geographicArea: "Shelby County, Indiana",
      state: "IN",
    }
  );

  assert.equal(evaluation.verificationNeeded, true);
  assert.ok(evaluation.informationGaps.includes("eligible applicant types"));
  assert.match(evaluation.requiredNextAction, /Verify current open status/i);
});
