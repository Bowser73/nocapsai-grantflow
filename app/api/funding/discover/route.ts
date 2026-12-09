import { NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db/prisma";
import { discoverPrograms } from "@/lib/funding-discovery/discover";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Please sign in to discover funding." }, { status: 401 });
  const organizationId = session.user.organizationId;
  if (!organizationId) return NextResponse.json({ error: "Set up your organization profile first." }, { status: 400 });
  try {
    const [org, applications] = await Promise.all([
      prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true, orgType: true, missionStatement: true, programsServices: true, targetPopulation: true, state: true, city: true } }),
      prisma.grantApplication.findMany({ where: { organizationId }, select: { id: true, status: true, opportunity: { select: { title: true, sourceUrl: true } } } }),
    ]);
    if (!org) return NextResponse.json({ error: "Organization profile unavailable." }, { status: 404 });
    const result = await discoverPrograms(org, applications.map(a => ({ id: a.id, status: a.status, ...a.opportunity })));
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load your funding discovery right now. Retry; this is not a zero-match result." }, { status: 503 });
  }
}
