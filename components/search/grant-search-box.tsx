"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FundingDiscovery } from "@/components/funding-discovery/funding-discovery";
import { queryRelevance } from "@/lib/search/query-relevance";
import { Search, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APPLICANT_FILTERS, type ApplicantFilter } from "@/lib/search/query";
import { profileRelevance } from "@/lib/search/profile-relevance";
import type { OrgProfileSnapshot } from "@/lib/funding-scout";
import { scoutTopics } from "@/lib/search/scout-topics";
import { opportunityChecks } from "@/lib/search/fit-checks";
import type { LiveSearchResult } from "@/lib/search/grants-gov";

const SUGGESTIONS = ["opioid", "youth sports", "mental health", "community outreach", "small business technology"];
const currency = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);

export function GrantSearchBox({ initialQuery = "", suggestions = SUGGESTIONS, initialApplicant = "all", autoSearch = false, profile, localCatalog }: {
  localCatalog?: { organizationKey: string; state?: string | null };
  profile?: OrgProfileSnapshot;
  initialQuery?: string;
  suggestions?: string[];
  initialApplicant?: ApplicantFilter;
  autoSearch?: boolean;
}) {
  const [source, setSource] = useState("federal");
  const [submittedQuery, setSubmittedQuery] = useState(initialQuery);
  const [submittedApplicant, setSubmittedApplicant] = useState(initialApplicant);
  const [showOtherResults, setShowOtherResults] = useState(true);
  const [query, setQuery] = useState(initialQuery);
  const [applicant, setApplicant] = useState<ApplicantFilter>(initialApplicant);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LiveSearchResult | null>(null);
  const request = useRef<AbortController | null>(null);

  const search = useCallback(async (q: string, filter: ApplicantFilter, offset = 0) => {
    if (!q.trim()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setRunning(true);
    setError(null);
    if (!offset) { setResult(null); setSubmittedQuery(q.trim()); setSubmittedApplicant(filter); setShowOtherResults(true); }
    try {
      const response = await fetch("/api/grants/discover", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q.trim(), applicant: filter, offset }), signal: controller.signal,
      });
      const data = await response.json().catch(() => { throw new Error("Search returned an unreadable response. Please retry shortly."); });
      if (!response.ok) throw new Error(data.error || "Search could not be completed.");
      if (!Array.isArray(data.opportunities) || typeof data.totalFound !== "number") throw new Error("Search returned an unexpected response. Please retry.");
      if (controller.signal.aborted) return;
      setResult(previous => offset && previous ? {
        ...data,
        opportunities: Array.from(new Map([...previous.opportunities, ...data.opportunities].map(item => [item.externalId, item])).values()),
        warnings: Array.from(new Set([...previous.warnings, ...data.warnings])),
      } : data);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Search failed. Please retry.");
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  }, []);

  useEffect(() => {
    setShowOtherResults(true);
    setQuery(initialQuery);
    setSubmittedQuery(initialQuery); setSubmittedApplicant(initialApplicant);
    setApplicant(initialApplicant);
    setResult(null);
    setError(null);
    setRunning(false);
    if (autoSearch && initialQuery.trim()) void search(initialQuery, initialApplicant);
    return () => { request.current?.abort(); };
  }, [initialQuery, initialApplicant, autoSearch, search]);

  const assessed = (result?.opportunities ?? []).map(item => ({ item, queryMatch: queryRelevance(item, result?.searchedQuery ?? ""), relevance: profile ? profileRelevance(item, profile) : null }))
    .sort((a,b) => b.queryMatch.rank - a.queryMatch.rank || (b.relevance?.rank ?? 0) - (a.relevance?.rank ?? 0));
  const relevant = assessed.filter(row => !row.relevance || row.relevance.rank >= 2);
  const displayed = showOtherResults ? assessed : relevant;

  return (
    <section aria-label="Find current funding" className="space-y-4">
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <h2 className="text-base font-semibold text-gray-900">{localCatalog ? "Find funding" : "Find current federal opportunities"}</h2>
        <p className="text-sm text-gray-600 mt-1 mb-4">
          Search Grants.gov now. Results include posted and forecast opportunities; a keyword match is not confirmation of eligibility.
          Use the source buttons below to review federal or local/private results for the same search. <Link className="underline" href="/foundations">Foundation Finder</Link> searches foundation records, not open grant announcements.
        </p>
        {profile && <div className="mb-4 rounded-lg bg-brand-50 p-3 text-sm">
          <p className="font-semibold">Searching for {profile.name}</p>
          <p>Profile topics: {scoutTopics(profile).join(", ")}. Your entered topic controls the search. Profile notes do not hide results unless you select the profile-only filter.</p>
          <p>Service area: {[profile.geographicArea, profile.state].filter(Boolean).join(" · ") || "Not recorded"}. Location eligibility still needs verification in each announcement.</p>
        </div>}
        <form onSubmit={event => { event.preventDefault(); void search(query, applicant); }} className="space-y-3">
          <div>
            <label htmlFor="grant-search-topic" className="block text-sm font-medium mb-1">Funding topic</label>
            <input id="grant-search-topic" type="search" maxLength={240} value={query}
              onChange={event => setQuery(event.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500"
              placeholder="e.g. opioid prevention or workforce training" required />
          </div>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1">
              <label htmlFor="grant-applicant-type" className="block text-sm font-medium mb-1">Applicant type</label>
              <select id="grant-applicant-type" value={applicant} onChange={event => setApplicant(event.target.value as ApplicantFilter)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
                {Object.entries(APPLICANT_FILTERS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
              </select>
            </div>
            <Button type="submit" loading={running} disabled={!query.trim()} icon={<Search size={15} />}>{running ? "Searching…" : "Search current opportunities"}</Button>
            <Link className="inline-flex items-center justify-center rounded-md border border-gray-300 px-3 py-2 text-sm" href={`/search?mode=library&q=${encodeURIComponent(query.trim())}`}>Search saved library</Link>
          </div>
        </form>
        <div aria-label="Suggested funding topics" className="flex flex-wrap gap-2 mt-3">
          {suggestions.slice(0, 6).map(topic => <button key={topic} type="button" disabled={running}
            onClick={() => { setQuery(topic); void search(topic, applicant); }}
            className="text-xs px-3 py-2 rounded-full border border-gray-300 hover:bg-brand-50 disabled:opacity-50">{topic}</button>)}
        </div>
        <p className="text-xs text-gray-500 mt-3">Use a topic, then verify location, award limits, registrations and project requirements in the official announcement. Those conditions are not inferred from your keywords.</p>
      </div>
      {localCatalog && <div aria-label="Funding sources" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={source === "federal"} onClick={()=>setSource("federal")} className={`rounded-lg border px-4 py-3 font-medium ${source === "federal" ? "bg-brand-100 border-brand-600" : "bg-white"}`}>Federal opportunities</button>
        <button type="button" aria-pressed={source === "local"} onClick={()=>setSource("local")} className={`rounded-lg border px-4 py-3 font-medium ${source === "local" ? "bg-brand-100 border-brand-600" : "bg-white"}`}>Local & private programs</button>
      </div>}
      {localCatalog && source === "local" && <FundingDiscovery {...localCatalog} initialQuery={submittedQuery} applicant={submittedApplicant} sharedSearch />}
      {source === "federal" && <>
      {running && <p role="status" className="text-sm text-gray-600">Checking Grants.gov and retrieving award and eligibility details…</p>}
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <strong>Search could not be completed.</strong> {error} This does not mean there are no opportunities.
        <Button type="button" variant="secondary" className="mt-2 block" onClick={() => void search(query, applicant)}>Retry search</Button>
      </div>}
      {result && <div className="space-y-3" aria-live="polite">
        <div className="text-sm text-gray-700">
          <h3 className="font-semibold">{displayed.length} shown · {result.opportunities.length} loaded from {result.totalFound} source keyword results</h3>
          <p>Search: “{result.searchedQuery}” · {APPLICANT_FILTERS[result.applicant].label}</p>
          <p className="text-xs text-gray-500">Sorted within the loaded page by connection to your search; this total is not a count of grants you qualify for.</p>
          <p className="text-xs text-gray-500">Checked {new Date(result.checkedAt).toLocaleString()}. No personal eligibility score has been assigned.</p>
        </div>
        {result.warnings.map(warning => <p key={warning} role="status" className="text-sm bg-amber-50 border border-amber-200 rounded-lg p-3">{warning}</p>)}
        {result.totalFound === 0 && <div className="border rounded-xl p-5 bg-white">
          <h3 className="font-semibold">No federal matches for this search</h3>
          <p className="text-sm mt-2">Try a broader topic or “All applicant types.” A zero federal result does not rule out local or private funding.</p>
          <Link className="inline-block underline mt-2 text-sm" href="/foundations">Explore foundation records</Link>
        </div>}
        {profile && <div className="rounded-lg border p-3 text-sm space-y-2">
          <p>Profile review is separate from your search. Research capacity, applicant rules and project requirements can still need confirmation even when the title matches.</p>
          {relevant.length === 0 && result.totalFound > 0 && <p>No stronger profile recommendations were established in this loaded page. The keyword results remain available below; this does not mean none match your search.</p>}
          <label className="flex gap-2 items-center"><input type="checkbox" checked={!showOtherResults} onChange={event => setShowOtherResults(!event.target.checked)} />Only show stronger profile leads ({relevant.length})</label>
        </div>}
        {displayed.map(({item, relevance, queryMatch}) => <article key={item.externalId} className="border border-gray-200 bg-white rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full px-2 py-1 bg-brand-50">{item.status === "forecasted" ? "Forecast — not yet an open application" : "Posted on Grants.gov"}</span>
            {!item.detailsAvailable && <span className="rounded-full px-2 py-1 bg-amber-50">Details need verification</span>}
          </div>
          <p className="text-sm font-semibold text-brand-700">{queryMatch.reason}</p>
          {relevance && <p className="text-sm font-medium">{relevance.reason}</p>}
          <h4 className="font-semibold text-gray-900">{item.title}</h4>
          <p className="text-sm text-gray-500">{item.funder} · {item.category}</p>
          <p className="text-sm text-gray-700 line-clamp-3">{item.description}</p>
          <dl className="grid gap-3 sm:grid-cols-2 text-sm">
            <div><dt className="font-medium">Award range</dt><dd>{item.awardMin !== null && item.awardMax !== null ? `${currency(item.awardMin)}–${currency(item.awardMax)}` : item.awardMax !== null ? `Up to ${currency(item.awardMax)}` : item.awardMin !== null ? `From ${currency(item.awardMin)}` : "Not provided — check announcement"}</dd></div>
            <div><dt className="font-medium">Deadline</dt><dd>{item.deadline ?? "Not provided — check announcement"}</dd></div>
            <div className="sm:col-span-2"><dt className="font-medium">Applicant categories from source</dt><dd>{item.eligibility.join("; ") || "Not retrieved — verify before applying"}</dd></div>
          </dl>
          {opportunityChecks(item).length > 0 && <ul className="space-y-1 text-sm text-amber-900 bg-amber-50 rounded-lg p-3">
            {opportunityChecks(item).map(check => <li key={check}>{check}</li>)}
          </ul>}
          <p className="text-xs text-gray-600">Next: check your applicant category, service area, project fit and registrations against the full announcement.</p>
          <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 underline">Read official opportunity <ExternalLink size={14} /></a>
          <Link className="block text-sm underline text-brand-700" href={`/opportunities/new?${new URLSearchParams({
            sourceName: item.funder,
            sourceUrl: item.sourceUrl,
            sourceClassification: "Research Lead",
            sourceIsVerifiedOpportunity: "false",
            fitReason: `Search lead: ${item.title}. Eligibility has not been confirmed.`,
            searchTerm: result.searchedQuery,
            applicationStatus: "ELIGIBILITY_REVIEW",
            nextAction: "Verify the official announcement, then complete and save this opportunity.",
          }).toString()}`}>Review and add to your pipeline</Link>
        </article>)}
        {result.nextOffset !== null && <Button type="button" variant="secondary" loading={running}
          onClick={() => void search(result.originalQuery, result.applicant, result.nextOffset!)}>Load more results</Button>}
      </div>}
      </>}
    </section>
  );
}
