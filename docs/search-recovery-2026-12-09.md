# GrantFlow search recovery — December 9, 2026

Base: Claude commit 70ea1d1520c3c9b64620b633d64e01df6c061072, branch fix/improve-search-20261209.

## Verified causes and changes

- The federal importer read search hits as though they included full synopsis, funding, and applicant data. It now requests the public fetchOpportunity endpoint for each returned opportunity, validates identity, and maps official description, agency, category labels, applicant categories, eligibility text, amounts, and cost-sharing information.
- Applicant filtering now uses Grants.gov's documented `eligibilities` field. Explicit selection is not broadened from guessed keywords. Unrestricted announcements remain research candidates, not guaranteed eligibility.
- Detail failures no longer erase earlier descriptions, amounts, eligibility, or focus areas. Records are flagged for manual review; incomplete responses and upstream errors are distinct from zero matches.
- Live-search results are displayed by the IDs actually returned, instead of being silently filtered again by the saved-library keyword rules. This prevents an independent second filter from hiding retrieved records.
- Search offers applicant selection and simple funding-topic examples. An empty initial search no longer displays 40 arbitrary grants. Global historical match percentages are not presented as personal eligibility scores.
- Scheduled broad discovery is preserved. No scheduled run was executed during this verification.
- Non-production build contexts skip the existing migration runner; this is not proof that preview runtime databases are isolated.

## Validation

- 56 automated tests passed, including 9 new provider regression tests.
- TypeScript and the optimized Next.js production build passed. Build emitted existing jose/Edge runtime compatibility warnings; authenticated runtime behavior still needs checking.
- Read-only live Grants.gov test: education / school districts returned 197 source keyword hits; first 25 retrieved, 25 official details retrieved. Sample descriptions contained 984 and 391 words. These counts are not personal matches or confirmed eligibility.
- A further technology/small-business live request received HTTP 503. The adapter surfaced an error instead of claiming zero matches. Other categories remain covered by fixtures rather than a complete live end-to-end test.
- No database credentials were loaded and no search-agent/scout database writes were executed. Only the read-only provider adapter called the public Grants.gov APIs.

Official API references:
- https://www.grants.gov/api/common/search2
- https://www.grants.gov/api/common/fetchopportunity

## Still unresolved — not production ready

- Local/private funding remains a small static source catalog plus URL import; this patch does not create live local/private discovery.
- Existing saved records are not repaired until retrieval runs against an authorized database. Verify preview database isolation before doing that.
- Personalized scouting still needs end-to-end relevance validation across actual business, nonprofit, school, and individual profiles. Broad scheduled discovery is not profile-specific retrieval.
- Federal retrieval currently loads one page of up to 25 results, clearly identified as a limited page.
- Authenticated browser-to-database behavior and current preview deployment still require verification. A successful build is not evidence of real-user search success.
- No Google Play release audit or approval is established by this search repair.

Changes are preview code only. No production rollout, Play Console edit, signing change, data migration, purchase, or paid AI call was performed. Additional spending: $0.
