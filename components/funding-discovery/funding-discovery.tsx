"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { APPLICANT_FILTERS, type ApplicantFilter } from "@/lib/search/query";
import { PROGRAMS } from "@/lib/funding-discovery/catalog";
import { Button } from "@/components/ui/button";
import { matchesQuery, type DiscoveryResult } from "@/lib/funding-discovery/discover";

export function FundingDiscovery({ organizationKey, state, initialQuery = "", sharedSearch = false, applicant = "all" }: { organizationKey: string; state?: string | null; initialQuery?: string; sharedSearch?: boolean; applicant?: ApplicantFilter }) {
  const [data, setData] = useState<DiscoveryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [kind, setKind] = useState("all");
  const [scope, setScope] = useState("all");
  const [openOnly, setOpenOnly] = useState(false);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError(null);
    try {
      const response = await fetch("/api/funding/discover", { signal: controller.signal, cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Funding sources are unavailable.");
      if (!Array.isArray(body.results) || typeof body.organization !== "string") throw new Error("Unexpected funding response. Please retry.");
      if (!controller.signal.aborted) setData(body);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not check sources.");
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    setData(null); setDraft(initialQuery); setQuery(initialQuery); setKind("all"); setScope("all"); setOpenOnly(false);
    void refresh(); return () => request.current?.abort();
  }, [organizationKey, initialQuery, refresh]);
  const selectedTypes: Record<string, string[]> = {business:["SMALL_BUSINESS"],nonprofit:["NONPROFIT_501C3"],otherNonprofit:["NONPROFIT_OTHER","NONPROFIT_501C4"],school:["SCHOOL"],university:["UNIVERSITY"],government:["GOVERNMENT"],individual:["INDIVIDUAL"],tribal:["TRIBAL"]};
  const results = data?.results.filter(r => matchesQuery(r, query, state) &&
    (applicant === "all" || (r.program.forProfitOnly ? applicant === "business" : !r.program.applicantTypes || r.program.applicantTypes.some(t=>selectedTypes[applicant]?.includes(t)))) &&
    (kind === "all" || (kind === "grants" ? ["Grant", "Grant + services"].includes(r.program.kind) : r.program.kind === kind)) &&
    (scope === "all" || (scope === "local" ? ["Indiana", "Rushville"].includes(r.program.scope) : ["US", "Worldwide"].includes(r.program.scope))) &&
    (!openOnly || r.availability === "Open application")) ?? [];
  return <section aria-label="Local and private funding" className="space-y-4 mb-8">
    <div className="rounded-xl border border-brand-200 bg-white p-5 space-y-3">
      <h2 className="text-xl font-semibold">Local & private funding for {data?.organization ?? organizationKey}</h2>
      <p className="text-sm text-gray-600">Search this limited catalog of reviewed programs. Your topic filters the catalog; your profile explains possible eligibility separately.</p>
      {!sharedSearch && <><form onSubmit={e => { e.preventDefault(); setQuery(draft); }} className="flex flex-col sm:flex-row gap-2">
        <label className="flex-1 text-sm font-medium">Local or private funding topic
          <input type="search" value={draft} maxLength={240} onChange={e => setDraft(e.target.value)} placeholder="Enter a project topic, location, or program name" className="block w-full rounded-lg border border-gray-300 px-3 py-2 mt-1" />
        </label>
        <Button type="submit" className="sm:self-end">Search local & private</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {["All profile leads", "education", "community", "technology", "business growth", "accessibility"].map(topic => <button key={topic} type="button" className="text-xs rounded-full border px-3 py-2 hover:bg-brand-50" onClick={() => { const q = topic === "All profile leads" ? "" : topic; setDraft(q); setQuery(q); }}>{topic}</button>)}
      </div>
      </>}
      {sharedSearch && <p className="text-sm">Topic: {query || "All reviewed programs"}. Applicant filter: {APPLICANT_FILTERS[applicant].label}. Use the search form above to change your search.</p>}
      <div className="flex flex-col sm:flex-row gap-3 text-sm">
        <label>Funding type<select aria-label="Funding type" value={kind} onChange={e => setKind(e.target.value)} className="block border rounded-lg px-2 py-2 mt-1">
          <option value="all">All funding types</option><option value="grants">Grants and grant + services</option><option>Technical assistance</option><option>Loan</option><option>Investment</option>
        </select></label>
        <label>Coverage<select aria-label="Funding coverage" value={scope} onChange={e => setScope(e.target.value)} className="block border rounded-lg px-2 py-2 mt-1">
          <option value="all">Local + nationwide</option><option value="local">Indiana / Rushville only</option><option value="national">Nationwide / worldwide</option>
        </select></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} />Open applications only</label>
      </div>
      <Button type="button" variant="secondary" loading={loading} onClick={() => void refresh()}>Recheck official sources</Button>
      <p className="text-xs text-gray-500">Coverage: {data?.coverage ?? PROGRAMS.length} reviewed programs, not an exhaustive web search. Rechecking reads public provider pages; it does not send your profile or apply for funding.</p>
    </div>
    {loading && <p role="status" className="text-sm">Checking official program pages and your existing applications…</p>}
    {error && <div role="alert" className="border border-red-200 rounded-lg p-4 text-sm text-red-800">{error} {data ? "Previous results remain below; their source checks have not been refreshed." : "No successful result has been loaded yet."}</div>}
    {data && <>
      <p aria-live="polite" className="text-sm font-semibold">{results.length} local/private programs shown · Rules reviewed {data.reviewedOn} · Source check {new Date(data.checkedAt).toLocaleString()}</p>
      <p className="text-xs text-gray-600">A fit explanation is not approval. “Evidence present” means reviewed page markers remain visible, not that every term was independently recertified. Unknown conditions stay visible. Open labels expire after the review window.</p>
      {results.length === 0 && <div className="rounded-lg border p-4"><p>No programs in this reviewed catalog match those filters. This is not proof no funding exists. Coverage includes selected business, educator, community and accessibility programs. It is not an exhaustive private-grant index.</p><Link className="block underline mt-2" href={`/search?q=${encodeURIComponent(query)}`}>Search this topic in current federal opportunities</Link><button className="underline mt-2" onClick={() => {if (!sharedSearch) {setDraft("");setQuery("");}setKind("all");setScope("all");setOpenOnly(false);}}>{sharedSearch ? "Reset local filters" : "Reset funding filters"}</button></div>}
      {results.map(r => <article key={r.program.id} className="rounded-xl border border-gray-200 bg-white p-5 space-y-3" aria-label={r.program.name}>
        <div className="flex gap-2 flex-wrap text-xs font-semibold">
          <span className="rounded-full bg-brand-50 px-2 py-1">{r.program.kind}</span>
          <span className="rounded-full bg-gray-100 px-2 py-1">{r.program.scope}</span>
          <span className={`rounded-full px-2 py-1 ${r.availability === "Open application" ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"}`}>{r.availability}</span>
          <span className="rounded-full bg-gray-100 px-2 py-1">{r.fit}</span>
        </div>
        <h3 className="text-base font-semibold">{r.program.name}</h3>
        <p className="text-sm text-gray-600">{r.program.provider} · {r.program.amount}</p>
        <p className="text-sm">{r.program.summary}</p>
        <p className="text-sm"><strong>Application window:</strong> {r.program.timing}</p>
        <p className="text-sm"><strong>Cost / obligation:</strong> {r.program.cost}</p>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div><h4 className="font-semibold">Why it may fit</h4><ul className="list-disc pl-5 mt-1 space-y-1">{r.reasons.map(t => <li key={t}>{t}</li>)}</ul></div>
          <div><h4 className="font-semibold">Still needs confirmation</h4><ul className="list-disc pl-5 mt-1 space-y-1">{r.gaps.map(t => <li key={t}>{t}</li>)}</ul></div>
        </div>
        <details className="text-sm"><summary className="cursor-pointer font-medium">Program requirements</summary><ul className="list-disc pl-5 mt-2 space-y-1">{r.program.requirements.map(t => <li key={t}>{t}</li>)}</ul></details>
        {r.tracked.length > 0 && <div className="rounded-lg bg-blue-50 p-3 text-sm"><strong>Already in your applications — check before reapplying.</strong>{r.tracked.map(a => <Link key={a.id} href={`/grants/${a.id}`} className="block underline mt-1">{a.title} · {a.status.replaceAll("_", " ")}</Link>)}</div>}
        <p className="text-sm"><strong>Next step:</strong> {r.program.nextAction}</p>
        <p className="text-xs text-gray-600">Source check: {r.sourceCheck}. {r.sourceCheck !== "Evidence present" ? "Current availability could not be reconfirmed; use the official page. Last-reviewed details are retained for research." : "Reviewed evidence is still on the page; confirm full terms before applying."}</p>
        <div className="flex flex-wrap gap-4 text-sm">
          <a href={r.program.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline text-brand-700">Official program and application</a>
          {r.program.additionalSource && <a href={r.program.additionalSource} target="_blank" rel="noopener noreferrer" className="underline text-brand-700">Additional official details</a>}
          {!r.tracked.length && r.fit !== "Profile mismatch" && <Link className="underline text-brand-700" href={`/opportunities/new?${new URLSearchParams({sourceName:r.program.name,sourceUrl:r.program.sourceUrl,sourceClassification:"Research Lead",sourceIsVerifiedOpportunity:"false",fitReason:r.reasons.join(" "),riskNotes:r.gaps.join(" "),applicationStatus:"ELIGIBILITY_REVIEW",nextAction:r.program.nextAction}).toString()}`}>Review for your pipeline</Link>}
        </div>
      </article>)}
    </>}
  </section>;
}
