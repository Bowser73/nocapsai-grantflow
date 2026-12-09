Act as a senior full-stack engineer and grant-data search specialist. Take over my existing NoCapsAI GrantFlow project and fix its funding discovery system.

I am frustrated with repeated superficial fixes. Returning hundreds of loosely related federal records or filtering a tiny handpicked list is not a working funding search. Diagnose the architecture, make substantive improvements, and demonstrate the results in the preview.

BUSINESS REQUIREMENTS

GrantFlow serves many customer types—not just my company:
- Small businesses and startups
- Nonprofits and community organizations
- Schools, colleges, teachers, and students
- Other eligible applicants

A user’s explicit search must control the requested topic. Their organization profile should help assess relevance and eligibility without silently replacing their query or hiding everything.

For NoCapsAI LLC, useful results should relate to an Indiana software, automation, and digital-services business. Specialized energy or medical research awards should not appear to be strong matches merely because their descriptions mention technology.

Support federal, state, local, foundation, and private funding. Clearly distinguish:
- Grants
- Loans and financing
- Equity investment
- Technical assistance
- Scholarships or individual education aid
- Funder directories and research leads

Never present these as interchangeable.

EXISTING PROJECT—RECOVER BEFORE EDITING

GitHub repository:
https://github.com/Bowser73/nocapsai-grantflow

Existing preview branch:
fix/search-and-funding-scout

Existing draft PR:
https://github.com/Bowser73/nocapsai-grantflow/pull/8

Last deployed preview commit:
d72e940064d4ad78c4e362f7b2ce8d417598c81c

Preview:
https://nocapsai-grantflow-git-fix-s-93e486-nathan-whittaker-s-projects.vercel.app/search

Production:
https://nocapsai-grantflow.vercel.app/

Prior agent workspace, if available:
/workspace/scratch/2069fe58e7eb/grantflow-audit

That workspace was Linux, not my local Windows computer. Verify your actual environment. Do not assume these files or browser sessions are accessible.

Inspect the current branch, remote changes, instructions, and draft PR before editing. Preserve existing work and user data. Do not recreate the application.

CURRENT IMPLEMENTATION AND KNOWN PROBLEMS

The previous agent:
- Connected federal search to the public Grants.gov API.
- Added parsing, pagination, and error handling.
- Added separate keyword-relevance and profile-fit explanations.
- Unified the query and applicant selector across federal and local/private views.
- Added a mobile navigation menu.
- Created a hardcoded catalog of only NINE local/private programs.
- Added educator/community entries to that catalog.

These changes do NOT solve broad funding discovery.

Example observed problem:
Searching “technology” for small businesses returned 305 federal keyword results, with specialized energy and biomedical research prominently displayed. Earlier screens also said zero profile connections. Changing labels alone is insufficient.

The local/private search is a filter over a small curated list, NOT a functioning broad search engine. Rechecking those nine provider pages does not discover new opportunities.

Relevant files:
- components/search/grant-search-box.tsx
- components/funding-discovery/funding-discovery.tsx
- components/funding-scout/funding-scout-view.tsx
- app/(dashboard)/search/page.tsx
- app/api/funding/discover/route.ts
- lib/search/grants-gov.ts
- lib/search/query.ts
- lib/search/query-relevance.ts
- lib/search/profile-relevance.ts
- lib/search/scout-topics.ts
- lib/funding-discovery/catalog.ts
- lib/funding-discovery/discover.ts
- lib/funding-scout.ts
- docs/local-private-funding-review.md
- scripts/check-grant-search.ts
- scripts/check-grant-search-ui.cjs
- scripts/check-local-funding.ts
- scripts/check-local-funding-ui.cjs

Inspect for remaining hardcoded company/customer assumptions throughout Scout and its recommendation logic. Previous code contained NoCapsAI-specific and other customer-specific wording. Generalize shared behavior without changing customer records.

WHAT TO DO

1. Reproduce the actual problems
Use the existing preview and inspect the code and network behavior. Identify whether each failure comes from:
- Missing source coverage
- Query interpretation
- Applicant filtering
- Geography
- Provider API behavior
- Stale data
- Ranking
- Incorrect eligibility assumptions
- UI state or pagination

Do not treat passing mocked tests or a large result count as proof that search is useful.

2. Implement real discovery beyond the fixed catalog
Evaluate legitimate provider APIs, public feeds, permitted searchable datasets, official state/local sources, and foundation/private funding sources.

Build a maintainable ingestion/search approach with:
- Source provenance and official links
- Deduplication
- Last-checked timestamps
- Deadline and application-status handling
- Applicant and geography metadata
- Explicit missing or uncertain fields
- Visible source failures and coverage limits

A reviewed catalog may remain as supplemental data, but must not masquerade as comprehensive search.

Do not scrape around access controls, bypass paywalls, or invent opportunities. If a necessary data provider requires credentials or payment, identify the exact dependency and cost. Continue all independent work, but do not purchase anything.

3. Fix relevance and eligibility
Separate:
- Relevance to the user’s query
- Fit with the selected applicant type
- Geographic eligibility
- Fit with the saved organization profile
- Project-specific prerequisites
- Whether applications are currently open

Use evidence from actual opportunity details. Do not assign fabricated confidence percentages or promise eligibility based on keywords.

Prioritize useful opportunities and explain why they appear. Keep broader results accessible without flooding the main recommendations with clearly unsuitable programs.

Do not rely solely on matching exact phrases in titles. Handle reasonable synonyms and natural-language requests without silently dropping important constraints.

4. Make the search experience straightforward
Use one coherent search flow.
Make source coverage, filters, funding type, geography, and application status understandable.
Distinguish:
- Genuine no matches
- Filters excluding matches
- Unsearched or unsupported sources
- Provider failures
- Stale or incomplete information

Preserve query/filter state across source switching and pagination. Do not display unrelated fallback results as matches.

5. Verify against realistic customer scenarios
At minimum test:
- Indiana software/automation small business seeking growth funding
- Nonprofit seeking food pantry or hunger-relief funding
- School or teacher seeking classroom supplies or education funding
- Student seeking tuition assistance, distinguished from institutional grants
- Community mental-health or suicide-prevention organization
- Agricultural business or rural community project
- An organization outside Indiana
- An impossible query
- Provider outage
- Expired or conflicting deadlines
- A query outside the saved organization’s usual interests
- Switching organizations without leaking prior profile or application data

For each scenario, show actual returned examples, official sources, match reasons, eligibility caveats, and limitations. Evaluate relevance, not just counts.

6. Finish in the preview
Run appropriate automated checks and manually test the deployed preview on desktop and mobile. Confirm the exact deployed commit. Fix failures you discover.

Provide:
- Root causes
- Changes made
- Data sources and actual coverage
- Before/after examples
- Test results
- Remaining blockers
- Preview URL and commit
- Any credentials or decisions still needed

Be candid if broad local/private discovery remains incomplete. Do not declare the application production-ready while its core search remains inadequate.

AUTHORIZATION AND BOUNDARIES

I authorize:
- Inspecting the repository and existing preview
- Modifying and testing code for this task
- Updating the existing preview branch and draft PR
- Uploading the necessary source, tests, and technical documentation to Bowser73/nocapsai-grantflow and triggering its Vercel PREVIEW deployment

Existing source may contain organization/customer references. Necessary repository updates are authorized, but do not put private application records, credentials, secrets, or customer data into logs, PR descriptions, screenshots, or reports.

I do NOT authorize:
- Merging into production
- Promoting or publishing a production deployment
- Google Play submission, publishing, or rollout
- Rebuilding or replacing Android bundles
- Changing signing keys or package identifiers
- Production database migrations or destructive changes
- Submitting grant applications
- Sending external communications
- Purchases, subscriptions, or paid service activation

Preserve preview authentication isolation and the existing safeguard that prevents preview deployments from running production database migrations.

Work autonomously within this scope. Ask only for genuinely missing access, credentials, or decisions. Start by recovering the current implementation and reproducing the failures, then carry the fixes through to a demonstrably better preview.
