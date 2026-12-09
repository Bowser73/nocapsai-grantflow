import test from "node:test";
import assert from "node:assert/strict";
import {
  assessSourceText,
  selectPrivateSources,
} from "../lib/funding-sources/private-discovery";
test("explicit closure outranks promotional open language", () => {
  const r = assessSourceText(
    "Applications are open in our archive. There is not currently an open Digital Ready grant.",
    "digital",
  );
  assert.equal(r.status, "CLOSED_OR_WATCHLIST");
  assert.deepEqual(r.matchedTerms, ["digital"]);
});
test("topics support schools and AI without forcing technology relevance", () => {
  assert.deepEqual(
    assessSourceText("Support for education and teachers.", "schools")
      .matchedTerms,
    ["schools"],
  );
  assert.deepEqual(
    assessSourceText("Funding for automation projects.", "AI").matchedTerms,
    ["ai"],
  );
  assert.deepEqual(
    assessSourceText("Youth sports programs.", "technology").matchedTerms,
    [],
  );
});
test("source selection respects applicant and state without claiming personal eligibility", () => {
  const business = selectPrivateSources("SMALL_BUSINESS", "IN");
  assert.ok(business.some(s => s.name.includes("Shophand")));
  assert.ok(business.some(s => s.name.includes("Indiana state")));
  assert.ok(business.every((s) => !s.name.includes("Rush")));
  assert.ok(
    selectPrivateSources("NONPROFIT_501C3", "IN").some((s) =>
      s.name.includes("Rush"),
    ),
  );
  assert.ok(
    !selectPrivateSources("NONPROFIT_501C3", "OH").some((s) =>
      s.name.includes("Rush"),
    ),
  );
});
test("unknown dates stay unknown and upcoming is not open", () => {
  assert.equal(
    assessSourceText("Grants support community programs.", "community").status,
    "VERIFY_OPEN_STATUS",
  );
  assert.equal(
    assessSourceText("Coming soon! Grants for schools.", "school").status,
    "UPCOMING",
  );
});

test('open to an applicant group is eligibility, not an application window',()=>{
 assert.equal(assessSourceText('Applications are open to any nonprofit serving the community.','community').status,'VERIFY_OPEN_STATUS');
 assert.equal(assessSourceText('Applications are open! Review the current dates.','grants').status,'SOURCE_SAYS_OPEN');
});

test("source coverage includes education, health, agriculture and arts without assuming technology", () => {
  assert.ok(selectPrivateSources("HIGHER_EDUCATION", "OH").some(s => s.name.includes("NEA")));
  assert.ok(selectPrivateSources("NONPROFIT_501C3", "CA").some(s => s.name.includes("Robert Wood")));
  assert.ok(selectPrivateSources("INDIVIDUAL", "IN").some(s => s.name.includes("Arts")));
  assert.ok(!selectPrivateSources("SMALL_BUSINESS", "OH").some(s => s.state === "IN"));
});

test("invitation-only calls never appear as open applications",()=>{
 const result=assessSourceText("Applications are open. Current grants are available by invitation only.","grants");
 assert.equal(result.status,"INVITATION_ONLY");
});
