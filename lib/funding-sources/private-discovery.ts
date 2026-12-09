export type PrivateSource = {
  name: string;
  url: string;
  applicants: string[];
  location: string;
  state?: string;
  directory?: boolean;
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
  {
    name: "NEA Foundation educator grants",
    url: "https://www.neafoundation.org/educator-grants-and-fellowships/",
    applicants: ["SCHOOL_K12", "HIGHER_EDUCATION", "INDIVIDUAL"],
    location: "US educators; NEA membership and program-specific requirements may apply",
    directory: true,
  },
  {
    name: "Robert Wood Johnson Foundation funding",
    url: "https://www.rwjf.org/en/grants/active-funding-opportunities.html",
    applicants: [],
    location: "Health equity programs; applicant and geography requirements vary by opportunity",
    directory: true,
  },
  {
    name: "Indiana state grant opportunities",
    url: "https://www.in.gov/sba/grants/state-agency-grant-opportunities/",
    applicants: [], state: "IN", directory: true,
    location: "Indiana; check each state agency solicitation",
  },
  {
    name: "Indiana agriculture funding",
    url: "https://www.in.gov/isda/grants-and-funding-opportunities/",
    applicants: [], state: "IN", directory: true,
    location: "Indiana agriculture and food systems; eligibility varies by program",
  },
  {
    name: "Indiana energy funding",
    url: "https://www.in.gov/oed/grants-and-funding-opportunities/index",
    applicants: [], state: "IN", directory: true,
    location: "Indiana energy programs; eligibility varies by solicitation",
  },
  {
    name: "Indiana Arts Commission",
    url: "https://www.in.gov/arts/index",
    applicants: [], state: "IN", directory: true,
    location: "Indiana arts programs; individual and organization requirements vary",
  },

  {
    name:"Awesome Foundation community projects", url:"https://www.awesomefoundation.org/en/faq",
    applicants:[], location:"Chapter and project requirements vary; check the chapter serving your area",
  },
  {
    name:"Sports Matter youth sports grants", url:"https://www.sportsmatter.org/s/get-involved/details",
    applicants:["NONPROFIT_501C3","SCHOOL_K12","COMMUNITY_GROUP"],
    location:"United States youth sports; check invitation and applicant requirements",
  },
  {
    name:"All Kids Play youth sports grants", url:"https://allkidsplay.org/youth-sports-grants/",
    applicants:["INDIVIDUAL","NONPROFIT_501C3"],
    location:"United States; family financial need or organization requirements apply",
  },
  {
    name:"Next Generation Farmer Fund", url:"https://youngfarmers.org/get-involved/next-generation-farmer-fund/",
    applicants:["INDIVIDUAL","SMALL_BUSINESS"],
    location:"US farmers; verify age, farm and project requirements",
  },

];
const synonyms: Record<string, string[]> = {
  ai: ["artificial intelligence", "automation"],
  education: ["education", "educator", "school", "student", "learning"],
  arts: ["arts", "artist", "artistic", "cultural"],
  health: ["health", "medical", "wellness"],
  agriculture: ["agriculture", "agricultural", "farm", "food"],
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
      new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:s|es)?\\b`, "i").test(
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
  const invitation = /(?:by )?invitation[- ]only/i.test(text);
  const status = invitation ? "INVITATION_ONLY" : closed
    ? "CLOSED_OR_WATCHLIST"
    : upcoming
      ? "UPCOMING"
      : open
        ? "SOURCE_SAYS_OPEN"
        : "VERIFY_OPEN_STATUS";
  const statusEvidence = (
    (invitation ? "The source includes an invitation-only requirement. Confirm whether your project has an invitation." : undefined) ??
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
      (!applicant || !s.applicants.length || s.applicants.includes(applicant)) &&
      (!s.state || s.state === state.toUpperCase()),
  );
}
