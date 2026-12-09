# Funding discovery review

December 9, 2026. Development preview only.

One query and applicant selector drive the federal and local/private source views. Federal results are ranked within the loaded page by their connection to the submitted query. Search relevance is distinct from profile eligibility review; unknown eligibility remains unknown. The default view retains all retrieved results. A new search resets the optional profile-only filter.

The local/private catalog has nine reviewed programs. These are public program records, not an exhaustive nationwide grant index. Each request checks public source text for expected markers, which is not full recertification of program terms. Source failure preserves research leads without labeling unverified availability as open. Historical or completed cycles are not automatically rolled forward.

Public source URLs and concise conditions are recorded in lib/funding-discovery/catalog.ts. Added educator and community sources:
- https://www.neafoundation.org/educator-grants-and-fellowships/student-success-grants/
- https://www.walmart.org/content/walmart-org/en_us/sparkgood/Join-Spark-Good/program/local-grants.html

The Walmart source contains conflicting deadlines and remains Needs recheck. School status alone does not establish an individual educator's membership or role. Program applicant categories and saved-profile fit are kept separate.

Existing-application detection is organization-scoped and read-only. No application records are copied into this document. Provider requests do not include profile information. No database schema changes, applications, registrations, production publication or paid services are part of this change.

Regression checks cover source errors versus zero results, stale requests, pagination, independent query/profile scoring, cross-sector queries, shared query/applicant state, program deadlines, conditional eligibility, duplicate detection with synthetic fixtures and organization isolation. The optimized build and automated checks must pass before preview deployment.

Remaining limitation: nationwide local/private source coverage is incomplete. Foundation records are not verified open applications. Do not advertise this catalog as comprehensive.
