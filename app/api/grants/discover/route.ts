import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { isApplicantFilter, searchTerms } from "@/lib/search/query";
import { GrantSearchError, searchGrantsGov } from "@/lib/search/grants-gov";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

// Search reads public data only. No grant, profile, or application records are changed.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Please sign in again to search." }, { status: 401 });
  let body;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid search request." }, { status: 400 });
  }
  if (!body || typeof body.query !== "string" || !body.query.trim() || body.query.length > 240 || !searchTerms(body.query).length ||
      !isApplicantFilter(body.applicant ?? "all") ||
      !Number.isInteger(body.offset ?? 0) || (body.offset ?? 0) < 0 || (body.offset ?? 0) > 10000) {
    return NextResponse.json({ error: "Use a search topic of 1–240 characters and a valid applicant filter." }, { status: 400 });
  }
  try {
    return NextResponse.json(await searchGrantsGov(body.query.trim(), body.applicant ?? "all", body.offset ?? 0));
  } catch (error) {
    return NextResponse.json({ error: error instanceof GrantSearchError ? error.message : "Search could not be completed. Please retry shortly." }, { status: 502 });
  }
}
