"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
type Result = {
  name: string;
  url: string;
  title: string;
  location: string;
  matchedTerms: string[];
  status: string;
  statusEvidence: string;
  retrieval: string;
  checkedAt: string;
  error: string | null;
};
const labels: Record<string, string> = {
  INVITATION_ONLY: "Invitation required — not an open application",
  DIRECTORY: "Funding directory — individual programs checked below",
  CLOSED_OR_WATCHLIST: "Closed / watchlist",
  UPCOMING: "Upcoming",
  SOURCE_SAYS_OPEN: "Source says applications are open — verify dates",
  VERIFY_OPEN_STATUS: "Application window needs verification",
  UNAVAILABLE: "Source unavailable",
};
export function PrivateFundingSearch({ initialApplicant = "", initialState = "" }: { initialApplicant?: string; initialState?: string }) {
  const [query, setQuery] = useState("");
  const [applicant, setApplicant] = useState(initialApplicant);
  const [state, setState] = useState(initialState);
  const [sourceUrl, setSourceUrl] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [searched, setSearched] = useState("");
  const [discovery, setDiscovery] = useState({discoveredLinks:0, checkedPrograms:0});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function search() {
    setBusy(true);
    setError("");
    setResults(null);
    try {
      const response = await fetch("/api/search/private", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, applicant, state, sourceUrl }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Search failed");
      setResults(data.results);
      setSearched(`${query} · ${applicant || "All applicant types"} · ${state || "No state selected"}`);
      setDiscovery({discoveredLinks:data.discoveredLinks ?? 0, checkedPrograms:data.checkedPrograms ?? 0});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="bg-white rounded-xl border p-5 space-y-3">
      <h2 className="font-semibold">
        Local, state and private funding
      </h2>
      <p className="text-sm text-gray-600">
        Search official funding pages and discover linked programs for your topic. Add a funder’s official
        program URL to check additional sources. These are research
        leads, not confirmed eligibility.
      </p>
      <label className="block text-sm">
        Funding topic
        <input
          className="block w-full border rounded p-2"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Education, arts, technology, community services…"
        />
      </label>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">
          Applicant type
          <select
            className="block border rounded p-2"
            value={applicant}
            onChange={(e) => setApplicant(e.target.value)}
          >
            <option value="">All applicant types</option>
            <option value="SMALL_BUSINESS">Small business / for-profit</option>
            <option value="NONPROFIT_501C3">501(c)(3) nonprofit</option>
            <option value="NONPROFIT_OTHER">Other nonprofit</option>
            <option value="SCHOOL_K12">School / educator</option>
            <option value="INDIVIDUAL">Individual / student</option>
            <option value="GOVERNMENT">Government</option>
            <option value="HIGHER_EDUCATION">College / university</option>
            <option value="TRIBAL">Tribal organization</option>
            <option value="COMMUNITY_GROUP">Community group</option>
            <option value="NONPROFIT_501C4">501(c)(4) nonprofit</option>
            <option value="OTHER">Other applicant</option>
          </select>
        </label>
        <label className="text-sm">
          State (two-letter code)
          <input
            className="block border rounded p-2"
            value={state}
            maxLength={2}
            onChange={(e) => setState(e.target.value.toUpperCase())}
            placeholder="IN"
          />
        </label>
      </div>
      <label className="block text-sm">
        Additional official funder URL (optional)
        <input
          className="block w-full border rounded p-2"
          type="url"
          value={sourceUrl}
          onChange={(e) => setSourceUrl(e.target.value)}
          placeholder="https://funder.example/grants"
        />
      </label>
      <Button onClick={search} disabled={busy || !query.trim()}>
        {busy ? "Checking official pages…" : "Check local and private sources"}
      </Button>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {results && (
        <div aria-live="polite" className="space-y-3">
          <p className="text-sm font-medium">Results for {searched}</p>
          <p className="text-sm">
            {results.filter(r => r.retrieval === "RETRIEVED").length} pages retrieved · {results.filter(r => r.retrieval === "FAILED").length} unavailable ·{" "}
            {results.filter((r) => r.matchedTerms.length > 0).length} with topic
            mentions. Coverage is limited to the sources shown, not all grants
            in your area.
          </p>
          <p className="text-sm">{discovery.checkedPrograms} program pages checked from {discovery.discoveredLinks} discovered links. Applicant and location choices guide discovery; they do not establish eligibility.</p>
          {!results.length && (
            <p>
              No starter source covers this combination yet. Add an official
              funder URL above to check it.
            </p>
          )}
          {results.map((r) => (
            <article key={r.url} className="border rounded p-3 space-y-1">
              <a
                className="font-semibold text-brand-700 underline"
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {r.name}
              </a>
              <p className="text-sm">{labels[r.status]}</p>
              <p className="text-sm text-gray-600">
                {r.error || r.statusEvidence}
              </p>
              <p className="text-sm">
                {r.matchedTerms.length
                  ? `Topic mentions: ${r.matchedTerms.join(", ")}`
                  : "No topic connection established from the retrieved text."}
              </p>
              <p className="text-xs text-gray-500">
                {r.location} · Checked {new Date(r.checkedAt).toLocaleString()}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
