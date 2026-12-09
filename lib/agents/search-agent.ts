/**
 * GrantFlow AI — Grants.gov Search Agent
 *
 * POSTs to the Grants.gov REST API, parses results, and upserts them into
 * the GrantOpportunity table. Safe to run concurrently with seeded data —
 * deduplication is by externalId (Grants.gov numeric ID).
 *
 * API docs: https://api.grants.gov/v1/api/search2
 */

import prisma from "@/lib/db/prisma";
import {
  startAgentRun,
  completeAgentRun,
  failAgentRun,
} from "@/lib/agents/logger";
import type {
  SearchAgentInput,
  SearchAgentOutput,
  GrantOpportunityResult,
} from "@/types";

import {
  retrieveFederalOpportunities,
  federalUpdate,
} from "@/lib/funding-sources/grants-gov";

export async function runSearchAgent(
  input: SearchAgentInput,
): Promise<SearchAgentOutput> {
  const agentRun = await startAgentRun({
    agentType: "SEARCH",
    applicationId: input.applicationId,
    triggeredById: input.triggeredById,
    inputPayload: { query: input.query, filters: input.filters },
  });
  const started = Date.now();
  try {
    const { records, totalFound } = await retrieveFederalOpportunities(
      input.query,
      input.filters?.orgTypes,
      fetch,
      input.offset ?? 0,
    );
    const results: GrantOpportunityResult[] = [];
    for (const record of records) {
      const m = record.mapped;
      // Only filter known values. Unknown amounts/deadlines remain research leads.
      if (
        input.filters?.awardMin != null &&
        m.awardMax != null &&
        m.awardMax < input.filters.awardMin
      )
        continue;
      if (
        input.filters?.awardMax != null &&
        m.awardMin != null &&
        m.awardMin > input.filters.awardMax
      )
        continue;
      if (
        input.filters?.deadlineBefore &&
        m.deadline &&
        m.deadline > input.filters.deadlineBefore
      )
        continue;
      await prisma.grantOpportunity.upsert({
        where: { externalId: m.externalId },
        create: m,
        update: federalUpdate(record),
      });
      results.push({
        id: m.externalId,
        title: m.title,
        funder: m.funder,
        description: m.description,
        category: m.category,
        awardMin: m.awardMin ?? undefined,
        awardMax: m.awardMax ?? undefined,
        deadline: m.deadline ?? undefined,
        sourceUrl: m.sourceUrl,
        dataQuality: m.dataQuality,
      });
    }
    const partial = records.filter((r) => !r.detailsRetrieved).length;
    await completeAgentRun(agentRun.id, {
      outputPayload: {
        count: results.length,
        query: input.query,
        detailsUnavailable: partial,
      },
      model: "grants-gov-api",
      durationMs: Date.now() - started,
      totalTokens: 0,
    });
    return {
      opportunities: results,
      totalFound,
      sourcesQueried: ["grants.gov"],
      sourceStatuses: [
        {
          name: "Grants.gov",
          type: "FEDERAL",
          status: "searched",
          message: `Retrieved ${records.length} listings from ${totalFound} federal keyword results and requested each opportunity's official details. ${partial} detail request(s) unavailable; those records require research. This is one source page, not an eligibility count.`,
        },
        {
          name: "Local, community, corporate, and private foundations",
          type: "LOCAL_PRIVATE",
          status: "not_searched",
          message: "These sources were not searched by this federal importer.",
        },
      ],
    };
  } catch (error) {
    await failAgentRun(
      agentRun.id,
      error instanceof Error ? error.message : String(error),
    );
    throw error;
  }
}
