import type { OrgProfileSnapshot } from "@/lib/funding-scout";
import { PROGRAMS, REVIEWED_ON, REVIEW_EXPIRES, type FundingProgram } from "./catalog";

export type Availability = "Open application" | "Contact administrator" | "Closed / upcoming" | "Needs recheck";
export interface TrackedApplication { id: string; status: string; title: string; sourceUrl: string }
export interface ProgramResult {
  program: FundingProgram;
  availability: Availability;
  sourceCheck: "Evidence present" | "Evidence not found" | "Unavailable";
  checkedAt: string; reviewedOn: string;
  fit: "Potential direct fit" | "Conditional project fit" | "Profile mismatch";
  reasons: string[]; gaps: string[];
  tracked: TrackedApplication[];
}
export interface DiscoveryResult { organization: string; results: ProgramResult[]; checkedAt: string; reviewedOn: string; coverage: number }

export function programAvailability(program: FundingProgram, now: Date): Availability {
  if (program.schedule === "unconfirmed") return "Needs recheck";
  if (program.schedule === "nea2027" && now >= new Date("2027-02-19T00:00:00Z")) return "Closed / upcoming";
  if (program.schedule === "freedom2026" && now > new Date("2027-01-01T04:59:59Z")) return "Closed / upcoming";
  if (program.schedule === "closed") return "Closed / upcoming";
  if (now >= new Date(REVIEW_EXPIRES) || now < new Date(`${REVIEWED_ON}T00:00:00Z`)) return "Needs recheck";
  if (program.schedule === "contact") return "Contact administrator";
  if (program.schedule === "monthly10") {
    const day = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Indiana/Indianapolis", day: "numeric" }).format(now));
    return day <= 10 ? "Open application" : "Closed / upcoming";
  }
  return "Open application";
}

export function fitProgram(program: FundingProgram, org: OrgProfileSnapshot) {
  const reasons: string[] = [];
  const gaps: string[] = [];
  let fit: ProgramResult["fit"] = "Potential direct fit";
  const business = org.orgType === "SMALL_BUSINESS";
  const state = org.state?.trim().toLowerCase();
  if (program.applicantTypes) {
    fit = program.applicantTypes.includes(org.orgType ?? "") ? "Conditional project fit" : "Profile mismatch";
    reasons.push("This program has specific applicant requirements; the saved organization type alone does not establish eligibility.");
    gaps.push(program.focus === "education" ? "Confirm the individual applicant's educator role and NEA membership. A school profile does not establish either." : "Confirm legal status, Deed verification and the participating facility's service area.");
  } else if (program.forProfitOnly && !business) {
    fit = org.orgType?.startsWith("NONPROFIT") || ["GOVERNMENT", "SCHOOL", "UNIVERSITY"].includes(org.orgType ?? "") ? "Profile mismatch" : "Conditional project fit";
    gaps.push("This program is for for-profit businesses; your profile does not establish that applicant type.");
  } else reasons.push(business ? "Your profile identifies a small business." : "This program accepts companies, individuals and nonprofits.");
  if (["Indiana", "Rushville"].includes(program.scope)) {
    if (state && !["in", "indiana"].includes(state)) {
      fit = "Profile mismatch"; gaps.push("Indiana business location is required; your profile lists another state.");
    } else if (!state) { if (fit !== "Profile mismatch") fit = "Conditional project fit"; gaps.push("Add your business state; an Indiana service area alone does not establish headquarters."); }
    else reasons.push("Your business profile lists Indiana.");
  } else reasons.push(program.scope === "Worldwide" ? "Applications are accepted worldwide." : "U.S. coverage; confirm the applicant and project meet the program’s geographic requirements.");
  if (program.scope === "Rushville") {
    if (/^rushville$/i.test(org.city?.trim() ?? "")) reasons.push("Your profile lists Rushville, the program's local area.");
    else { if (fit !== "Profile mismatch") fit = "Conditional project fit"; gaps.push("Confirm the business is within Rushville city limits, not merely serving Rush County."); }
    gaps.push("Verify the street address, employment/revenue limits and willingness to borrow; they are not established by city alone.");
  }
  const profileText = [org.missionStatement, org.programsServices, org.targetPopulation].join(" ");
  if (program.focus === "disability") {
    if (fit !== "Profile mismatch") fit = "Conditional project fit";
    if (/disabilit|accessib|assistive/i.test(profileText)) reasons.push("Your profile mentions accessibility or disability-related work.");
    else gaps.push("The saved profile does not establish a disability-benefit project. This is a possible project route, not a current eligibility match.");
    gaps.push("Document actual beneficiaries and meaningful disabled leadership; no owner identity is inferred.");
  } else if (program.focus === "venture") {
    if (fit !== "Profile mismatch") fit = "Conditional project fit";
    if (/software|\bai\b|app|automation/i.test(profileText)) reasons.push("Your profile describes software/automation work that could support a scalable product case.");
    gaps.push("High-growth market, investor readiness, traction and acceptance of investment terms are not established by the profile.");
  } else if (program.focus === "technology") {
    if (/software|\bai\b|app|automation|technology/i.test(profileText)) reasons.push("Your profile describes technology development, relevant to eligible technical projects.");
    else { if (fit !== "Profile mismatch") fit = "Conditional project fit"; gaps.push("Identify a specific eligible technical project first."); }
    gaps.push("The project must use expertise outside your company; internal development and marketing are not covered.");
  } else if (program.focus === "education" || program.focus === "community") {
    reasons.push("Review the project purpose against the education or community priorities listed by the provider.");
  } else reasons.push("Broad business-growth eligibility may apply across industries; confirm the proposed use of funds.");
  gaps.push("Confirm all remaining provider rules and your proposed use of funds. This is not an eligibility approval.");
  return { fit, reasons, gaps };
}

export function trackedFor(program: FundingProgram, applications: TrackedApplication[]) {
  const aliases: Record<string, RegExp> = {
    shophand: /shophand.*boost/i, verizon: /verizon.*digital ready/i,
    "business-freedom": /business freedom grant/i, "awesome-disability": /awesome.*disability/i,
    intap: /\bintap\b|indiana technical assistance/i, elevate: /elevate ventures/i,
    "rushville-loan": /rushville.*(loan|development)/i,
  };
  return applications.filter(app => aliases[program.id]?.test(app.title) || app.sourceUrl.split(/[?#]/)[0].replace(/\/$/, "") === program.sourceUrl.replace(/\/$/, ""));
}

export function matchesQuery(result: ProgramResult, query: string, state?: string | null) {
  const ignore = new Set("find show me for a an the and or in near grants grant funding opportunities opportunity please my business small".split(" "));
  const terms = (query.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(t => t.length > 1 && !ignore.has(t));
  const p = result.program;
  const haystack = [p.name, p.provider, p.summary, p.scope, ...p.keywords,
    ...(["US", "Worldwide"].includes(p.scope) && /^(in|indiana)$/i.test(state ?? "") ? ["Indiana", "Rushville"] : [])].join(" ").toLowerCase();
  // A location term must not make an unrelated subject match every program.
  const subjects = terms.filter(t => !["indiana", "rushville", "county", "us", "usa"].includes(t));
  const matchTerms = subjects.length ? subjects : terms;
  return !matchTerms.length || matchTerms.every(term => new RegExp(`\\b${term}\\b`, "i").test(haystack));
}

export function visiblePageText(html: string) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#(?:39|x27);|&apos;/gi, "'")
    .replace(/\s+/g, " ").trim().toLowerCase();
}
// Provider URLs are fixed catalog entries. Never accept an arbitrary URL from a
// user. Block redirects so no provider can redirect server requests internally.
export async function checkSource(program: FundingProgram, fetcher: typeof fetch = fetch): Promise<ProgramResult["sourceCheck"]> {
  try {
    const response = await fetcher(program.sourceUrl, { method: "GET", redirect: "error", signal: AbortSignal.timeout(9000), cache: "no-store", headers: { Accept: "text/html" } });
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html") || !response.body) return "Unavailable";
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = "", bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4_000_000) { await reader.cancel(); return "Unavailable"; }
      html += decoder.decode(value, { stream: true });
    }
    html += decoder.decode();
    const text = visiblePageText(html);
    return program.evidence.every(e => text.includes(e.toLowerCase())) ? "Evidence present" : "Evidence not found";
  } catch { return "Unavailable"; }
}

export async function discoverPrograms(org: OrgProfileSnapshot, applications: TrackedApplication[], now = new Date(), fetcher: typeof fetch = fetch): Promise<DiscoveryResult> {
  const checkedAt = now.toISOString();
  const results = await Promise.all(PROGRAMS.map(async program => {
    const sourceCheck = await checkSource(program, fetcher);
    let availability = programAvailability(program, now);
    // Keep known closed deadlines closed even if rechecking fails. A changed or
    // unreadable source can never turn into a freshly confirmed open listing.
    if (sourceCheck !== "Evidence present" && availability !== "Closed / upcoming") availability = "Needs recheck";
    return { program, availability, sourceCheck, checkedAt, reviewedOn: REVIEWED_ON, ...fitProgram(program, org), tracked: trackedFor(program, applications) };
  }));
  const rank = (r: ProgramResult) => (r.fit === "Profile mismatch" ? 100 : 0) + (r.availability === "Closed / upcoming" ? 40 : 0) + (r.availability === "Needs recheck" ? 20 : 0) + (r.tracked.length ? 10 : 0) + (r.program.kind === "Loan" || r.program.kind === "Investment" ? 5 : 0) + (r.fit === "Conditional project fit" ? 3 : 0);
  results.sort((a, b) => rank(a) - rank(b));
  return { organization: org.name, results, checkedAt, reviewedOn: REVIEWED_ON, coverage: PROGRAMS.length };
}
