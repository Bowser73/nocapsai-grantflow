# GrantFlow search and Funding Scout repair

Prepared December 9, 2026. Review branch: `fix/search-and-funding-scout`.
Base: `aa473b16fdf5eb57b23b14b1d2a2b84c57f7cd32` in `Bowser73/nocapsai-grantflow`.

## What this change does

The existing suggested sentences were sent to a whole-string database filter. Even after a live fetch, the page applied the same filter again, potentially hiding fetched results. Ordinary search also depended entirely on saved library records. Funding Scout produced a planning report, not a live opportunity search.

- Search and suggestion buttons now call a new authenticated, read-only discovery route. The UI displays the actual returned results without a second database filter or a prerequisite database write.
- Discovery uses the currently documented public Grants.gov `search2` and `fetchOpportunity` APIs. It validates response envelopes, distinguishes failures from true zero matches, and retrieves source descriptions, award ranges and applicant categories. Missing facts remain unknown.
- Applicant filters distinguish 501(c)(3), other nonprofits, businesses and individuals. These filters are not personal eligibility approvals.
- Results show source links, posted/forecast status, retrieval time, deadlines and partial-detail warnings. Pagination keeps earlier results. Aborted or late requests cannot replace a newer search.
- Saved-library search remains available with token matching across fields. Misleading “Live” labels and global personal-match percentages were removed from those saved results.
- Funding Scout starts one live search from an editable topic selected from the current organization's profile. Additional topic buttons run real searches. Profile changes clear old results.
- Existing local/private source recommendations remain clearly separated as research guidance, not verified open awards.
- Clinical trials, research centers and SBIR/STTR titles get review warnings. These are prompts to check suitability, not automated eligibility judgments.
- A result can enter the existing manual review-and-add workflow. That screen still requires the user to verify and complete facts before saving. Searching itself does not create applications or automatically fill the shared grant library.

## Evidence and checks

| Check | Result |
| --- | --- |
| Search regression suite | 13 checks passed |
| Interactive React DOM suite | 6 checks passed: suggestions, pagination, error/retry, stale response, Scout run, organization switch |
| Existing Funding Scout checks | Passed |
| Existing opportunity evaluation checks | Passed |
| TypeScript | Passed |
| ESLint on changed implementation/tests | Passed |
| Production-format Next.js build | Passed on final code |
| Real public API: opioid / nonprofit filter | 130 results; first 20 retrieved with details; next page offset 20 |
| Real public API: technology / business filter | 305 results; first 20 retrieved with details; next page offset 20 |
| Suggested topics, unfiltered public API | All returned results: opioid 141; youth sports 96; mental health 696; community outreach 589; small business technology 610 |
| Previously installed dependency versions | Unchanged; jsdom added for development-only interaction tests |

Counts are observations at audit time, not guaranteed future search totals or eligible-award counts. Live API checks used public, read-only endpoints and no production database or paid AI calls.

Both the old Grants.gov endpoint and the new endpoint responded successfully during diagnosis. This repair does not claim the old endpoint was dead or that the precise cause of every production zero-result search has been established.

## Reproduce

Use the lockfile. No production credentials are needed for the mocked checks:

```sh
npm ci --ignore-scripts
node node_modules/prisma/build/index.js generate
npm run test:search
node --import tsx scripts/check-funding-scout.ts
node --import tsx scripts/check-opportunity-evaluation.ts
npm run typecheck
node node_modules/next/dist/bin/next build
```

The direct Next.js build above intentionally does not run the repository's `npm run build`, which includes a deployment migration step. No database migration was run during this work.

## Remaining release gates

1. Confirm the deployment uses this repository/version and inspect the original production failure logs, if available.
2. With owner approval, create a test deployment and verify signed-in searches, real organization selection, mobile layout, source links, and the manual review-and-add workflow. The DOM tests use controlled responses; they are not a signed-in production browser test.
3. Verify actual hosting timeouts and rate behavior. The route allows 60 seconds, caps each page at 20 results and uses bounded detail concurrency and per-request timeouts. Production hosting support has not been inspected.
4. Obtain approval for production deployment. This patch changes the web app, not the signed Android bundle; Android/Play Console readiness is still a separate, incomplete audit.

The build reports warnings in existing `jose`/NextAuth Edge imports for CompressionStream and DecompressionStream. Authentication dependencies and middleware were not changed; validate sign-in in the test deployment.

## Deliberate scope limits

- No invented grants, awards, deadlines, “verified eligibility” labels or personal match percentages.
- This iteration searches federal opportunities. Local/private discovery continues through the existing Foundation Search and research sources; it is not a new nationwide private-grant feed.
- Keywords are topic search, not natural-language enforcement of dollar ceilings or geography. The interface says so. Final geography, budget, registrations and eligibility still require the official announcement.
- Clinical/research warnings are limited text-based prompts, not a complete suitability engine.
- The legacy `/api/agents/search` remains for compatibility. The repaired screens use `/api/grants/discover`.
- No production source, data, signing keys, Play settings, testers, prices or releases changed. No external messages or purchases. Spending initiated: $0.

## Deployment approval proposal

Deploy this reviewed change to a test preview of the existing GrantFlow web application first. Expected result: direct live results and actionable Scout searches, with the existing review workflow preserved. Risks: provider downtime or throttling, hosting timeouts, auth/session behavior and manual-intake regressions still need signed-in preview validation. No schema migration is needed by this patch. Keep production and Play submission unchanged until those checks pass and the owner approves the specific release.

Owner approved a test preview deployment on December 9. Builds now skip the existing migration script unless VERCEL_ENV explicitly equals production, before any database access. Confirmed production migration behavior is unchanged; missing environment metadata fails closed by skipping schema writes. The preview safeguard passed with an unreachable dummy DATABASE_URL, confirming no database connection was attempted. Vercel project settings and signed-in verification remain pending authentication; production promotion is not authorized.


## December 9 profile relevance follow-up

Owner reported 40 unrelated results. Browser inspection confirmed those were in the existing production /search page, with the preview still unauthenticated. The saved profile is correctly SMALL_BUSINESS and describes AI readiness, automation, websites, and rural Indiana services. No production records or settings were changed.

Preview changes: main search now uses profile-derived suggestions and displays the organization and service area. Both Search and Scout explain title/description topic connections, sort stronger title connections first, and hide results without a profile connection by default. Other keyword results remain available through an explicit checkbox. Specialized clinical/biomedical research is screened separately when the profile does not establish that capability. This is conservative topic screening, not verified eligibility, geographic eligibility, a grant award prediction, or an exhaustive recommendation engine. Only fetched pages are screened; load more remains available. A preview-only banner distinguishes testing from the published app.

Validation: 13 search logic tests and 7 interactive DOM tests pass, including the reported unrelated clinical-award case, visibility toggle, real search request wiring, pagination, provider errors, and organization switching. Signed-in deployed preview verification is still pending owner login; production behavior is not fixed until a separate production deployment is approved.

Preview authentication defect reproduced: navigating preview /search redirected to the production dashboard. Installed Auth.js source confirms AUTH_URL/NEXTAUTH_URL override incoming request origins. Preview configuration now clears those overrides only in the preview process, using the already trusted request host. Production environment configuration is unchanged. Login callback paths are restricted to local paths so an old absolute callback cannot send the user away. Regression checks cover preview isolation and unchanged production settings; deployed routing must be verified after build.

Signed-in preview routing is now verified: /search remains on the preview host and renders NOCAPSAI LLC, its actual service area, and the small-business applicant filter. Both Search and Funding Scout successfully fetched 20 of 70 current AI keyword results on December 9. Live review exposed chemical-engineering awards with incidental AI mentions. Default screening was tightened to direct title-topic connections; research-focused awards need a research program established in the profile. Broad/description-only results remain explicitly available for exploration. A zero screened count is distinguished from provider failure and from the full federal keyword count.

Final signed-in checks: manually entered small-business search returned 244 keyword results and pagination worked. The final AI search loaded all 70 results without errors; none passed the conservative direct-profile screen. Expanding broad/unverified results displayed all 70. This is evidence of functioning retrieval, not evidence NoCapsAI has 70 eligible grants or that the screening is exhaustive. Local/private program discovery remains a coverage gap; Scout provides research sources, not verified current awards. Corrected funder mapping to prefer the agency record because a live synopsis agencyName contained a contact person's name. No production data, Google Play settings, applications, signing keys or artifacts were changed. No purchases or paid API calls were made.
