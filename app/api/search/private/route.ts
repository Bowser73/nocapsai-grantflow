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
  const results = await Promise.all(
    sources.map(async (source) => {
      try {
        const page = await fetchOfficialPage(source.url);
        return {
          ...source,
          ...assessSourceText(page.text, query),
          title: page.title,
          url: page.url,
          checkedAt: page.checkedAt,
          retrieval: "RETRIEVED",
          error: null,
        };
      } catch (error) {
        return {
          ...source,
          title: source.name,
          matchedTerms: [],
          status: "UNAVAILABLE",
          statusEvidence: "",
          checkedAt: new Date().toISOString(),
          retrieval: "FAILED",
          error:
            error instanceof ImportValidationError ? `${error.message} Open the source directly; availability is unverified.` : "The source could not be read. Open it directly; this is not evidence that no funding exists.",
        };
      }
    }),
  );
  results.sort((a, b) => b.matchedTerms.length - a.matchedTerms.length);
  return NextResponse.json({
    results,
    coverage:
      "Live checks of selected funder pages, not a comprehensive web search. Keyword overlap is not confirmed eligibility. Add an official funder URL to search beyond the starter sources.",
  });
}
