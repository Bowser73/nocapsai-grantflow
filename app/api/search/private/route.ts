import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  fetchOfficialPage,
  normalizeOfficialUrl,
  ImportValidationError,
} from "@/lib/opportunity-import";
import {
  assessSourceText,
  selectPrivateSources,
  type PrivateSource,
} from "@/lib/funding-sources/private-discovery";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query || query.length > 200)
    return NextResponse.json(
      { error: "Enter a funding topic (up to 200 characters)." },
      { status: 400 },
    );
  const applicant = typeof body.applicant === "string" ? body.applicant : "";
  const state =
    typeof body.state === "string" ? body.state.trim().toUpperCase() : "";
  const sources: PrivateSource[] = [...selectPrivateSources(applicant, state)];
  if (body.sourceUrl) {
    try {
      const url = normalizeOfficialUrl(String(body.sourceUrl));
      if (!sources.some((s) => s.url === url.href))
        sources.push({
          name: url.hostname,
          url: url.href,
          applicants: [],
          location:
            "User-provided source; verify funder identity and service area",
        });
    } catch {
      return NextResponse.json(
        { error: "Enter a public HTTPS funder page." },
        { status: 400 },
      );
    }
  }
  async function check(source: PrivateSource) {
      try {
        const page = await fetchOfficialPage(source.url);
        const assessment = assessSourceText(page.text, query);
        return {
          ...source, ...assessment,
          status: source.directory ? "DIRECTORY" : assessment.status,
          statusEvidence: source.directory ? "Funding directory: review individual program pages for current dates and eligibility." : assessment.statusEvidence,
          title: page.title, url: page.url, checkedAt: page.checkedAt,
          retrieval: "RETRIEVED", error: null,
          links: source.directory ? page.links : [],
        };
      } catch (error) {
        return { ...source, title: source.name, matchedTerms: [] as string[], status: "UNAVAILABLE", statusEvidence: "", checkedAt: new Date().toISOString(), retrieval: "FAILED", links: [] as {title:string;url:string}[], error: error instanceof ImportValidationError ? `${error.message} Open the source directly; availability is unverified.` : "The source could not be read. This is not evidence that no funding exists." };
      }
  }
  const results = await Promise.all(
    sources.map(check),
  );
  // Follow a bounded selection of real program links, ranked by the requested topic.
  // A missing match never becomes a fabricated opportunity or a zero-coverage claim.
  const seen = new Set(results.map(r => r.url));
  const candidates = results.flatMap(parent => parent.links.map(link => ({
    ...link, parent,
    score: assessSourceText(link.title + " " + new URL(link.url).pathname, query).matchedTerms.length,
  }))).filter(link => {
    if (seen.has(link.url)) return false;
    seen.add(link.url); return true;
  }).sort((a,b) => b.score - a.score);
  const selected = candidates.slice(0, 8);
  const programs = await Promise.all(selected.map(link => check({
    name: link.title, url: link.url, applicants: [],
    directory: /other.*opportunities|funding directory/i.test(link.title),
    location: link.parent.location,
  })));
  results.push(...programs);

  results.sort((a, b) => b.matchedTerms.length - a.matchedTerms.length);
  return NextResponse.json({
    results: results.map(({ links, ...result }) => result),
    discoveredLinks: candidates.length,
    checkedPrograms: programs.length,
    coverage:
      "Live official funding pages and up to eight discovered program pages per search. Keyword overlap is not confirmed eligibility. Coverage is limited to participating sources and is not a comprehensive web search.",
  });
}
