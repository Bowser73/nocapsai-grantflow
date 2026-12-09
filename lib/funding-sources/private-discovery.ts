export type PrivateSource = {
  name: string;
  url: string;
  applicants: string[];
  location: string;
  state?: string;
};
// Source entry points, not a database of asserted open grants. Each is fetched live.
export const PRIVATE_SOURCES: PrivateSource[] = [
  {
    name: "Shophand Small Business Boost",
    url: "https://www.shophand.com/small-business-boost-grant",
    applicants: ["SMALL_BUSINESS"],
    location: "Check business and program requirements",
  },
  {
    name: "Verizon Small Business Digital Ready",
    url: "https://digitalready.verizonwireless.com/funding/details",
    applicants: ["SMALL_BUSINESS"],
    location: "United States; check program requirements",
  },
  {
    name: "Walmart Spark Good Local Grants",
    url: "https://www.walmart.org/content/walmart-org/en_us/sparkgood/Join-Spark-Good/program/local-grants.html",
    applicants: [
      "NONPROFIT_501C3",
      "NONPROFIT_OTHER",
      "SCHOOL_K12",
      "GOVERNMENT",
    ],
    location: "Must serve the participating facility’s local area",
  },
  {
    name: "Rush County Community Foundation",
    url: "https://rushcountyfoundation.org/grants/",
    applicants: ["NONPROFIT_501C3", "SCHOOL_K12", "INDIVIDUAL"],
    location: "Rush County, Indiana; programs differ by applicant",
    state: "IN",
  },
];
const synonyms: Record<string, string[]> = {
  ai: ["artificial intelligence", "automation"],
  school: ["school", "education", "teacher", "student"],
  schools: ["school", "education", "teacher", "student"],
  nonprofit: ["nonprofit", "non-profit", "501(c)(3)"],
  technology: ["technology", "digital", "software", "automation"],
};
export function assessSourceText(text: string, query: string) {
  const lower = text.toLowerCase();
  const terms = [
    ...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []),
  ].filter(
    (t) =>
      ![
        "find",
        "grant",
        "grants",
        "funding",
        "for",
        "the",
        "and",
        "in",
        "a",
      ].includes(t),
  );
  const matchedTerms = terms.filter((t) =>
    (synonyms[t] ?? [t]).some((word) =>
      new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(
        lower,
      ),
    ),
  );
  // Report explicit evidence, never derive dates or a personal eligibility score.
  const closed = text
    .match(
      /[^.!?]*(?:not currently an open|applications? (?:are |is )?closed|not accepting applications)[^.!?]*[.!?]?/i,
    )?.[0]
    ?.trim();
  const upcoming = text
    .match(
      /[^.!?]*(?:coming soon|applications? (?:will |re)?open (?:on|in))[^.!?]*[.!?]?/i,
    )?.[0]
    ?.trim();
  const open = text
    .match(
      /[^.!?]*(?:applications? (?:are |is )?(?:now )?open(?!\s+to\b)|currently accepting applications)[^.!?]*[.!?]?/i,
    )?.[0]
    ?.trim();
  const status = closed
    ? "CLOSED_OR_WATCHLIST"
    : upcoming
      ? "UPCOMING"
      : open
        ? "SOURCE_SAYS_OPEN"
        : "VERIFY_OPEN_STATUS";
  const statusEvidence = (
    closed ??
    upcoming ??
    open ??
    "The retrieved page does not establish a current application window."
  )
    .split(/\s+/)
    .slice(0, 22)
    .join(" ");
  return { matchedTerms, status, statusEvidence };
}
export function selectPrivateSources(applicant: string, state: string) {
  return PRIVATE_SOURCES.filter(
    (s) =>
      (!applicant || s.applicants.includes(applicant)) &&
      (!s.state || s.state === state.toUpperCase()),
  );
}
