"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Sparkles, Zap, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const SUGGESTIONS = [
  "education",
  "youth sports",
  "mental health",
  "community outreach",
  "technology",
];
const APPLICANTS = [
  ["", "All applicant types"],
  ["SMALL_BUSINESS", "Small businesses / for-profit"],
  ["NONPROFIT_501C3", "501(c)(3) nonprofits"],
  ["NONPROFIT_OTHER", "Other nonprofits"],
  ["SCHOOL_K12", "School districts"],
  ["HIGHER_EDUCATION", "Colleges and universities"],
  ["INDIVIDUAL", "Individuals"],
  ["GOVERNMENT", "Government"],
  ["TRIBAL", "Tribal organizations"],
];

export function GrantSearchBox({
  initialQuery = "",
  initialApplicant = "",
  offset = 0,
  total = 0,
  live = false,
}: {
  initialQuery?: string;
  initialApplicant?: string;
  offset?: number;
  total?: number;
  live?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [applicant, setApplicant] = useState(initialApplicant);
  const [isLiveSearching, setIsLiveSearching] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  function handleSearch(q = query) {
    if (!q.trim()) return;
    router.push(`/search?q=${encodeURIComponent(q.trim())}`);
  }

  async function handleLiveSearch(nextOffset = 0, topic = query) {
    if (isLiveSearching) return;
    const q = topic.trim();
    if (!q) return;
    setIsLiveSearching(true);
    setLiveError(null);
    try {
      const res = await fetch("/api/agents/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: q,
          offset: nextOffset,
          orgTypes: applicant ? [applicant] : [],
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(
          (err as { error?: string }).error ?? `Error ${res.status}`,
        );
      }
      const result = await res.json();
      const ids = result.opportunities
        .map((opportunity: { id: string }) => opportunity.id)
        .join(",");
      // Display the returned source records, rather than silently re-filtering them in the saved library.
      router.push(
        `/search?q=${encodeURIComponent(q)}&live=1&ids=${encodeURIComponent(ids)}&applicant=${encodeURIComponent(applicant)}&offset=${nextOffset}&total=${result.totalFound}`,
      );
      router.refresh();
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Live search failed");
    } finally {
      setIsLiveSearching(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
      <div className="flex items-center gap-2 mb-1">
        <Sparkles size={16} className="text-brand-500" />
        <h2 className="text-sm font-semibold text-gray-900">Grant Search</h2>
      </div>
      <p className="text-xs text-gray-500 mb-4">
        Search current federal grants by topic and applicant type. Press Enter or choose a suggested topic to search. Use the local, state and private search below for other funders.
      </p>

      {live && query === initialQuery && applicant === initialApplicant && (
        <div className="flex flex-wrap items-center gap-3 mb-4" aria-live="polite">
          <span className="text-sm">Federal source results {total > offset ? offset + 1 : 0}–{Math.min(offset + 25, total)} of {total}</span>
          <Button disabled={isLiveSearching || offset === 0} onClick={() => handleLiveSearch(Math.max(0, offset - 25))}>Previous results</Button>
          <Button disabled={isLiveSearching || offset + 25 >= total} onClick={() => handleLiveSearch(offset + 25)}>Next results</Button>
        </div>
      )}
      <label className="block text-xs text-gray-600 mb-3">
        Applicant type for federal search
        <select
          value={applicant}
          onChange={(e) => setApplicant(e.target.value)}
          className="block w-full border rounded-md p-2 mt-1"
        >
          {APPLICANTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleLiveSearch()}
            className="w-full pl-9 pr-4 h-10 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            placeholder='Funding topic, e.g. "workforce development"'
          />
        </div>
        <Button
          onClick={() => handleLiveSearch()}
          disabled={isLiveSearching || !query.trim()}
          icon={
            isLiveSearching ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Zap size={15} className="text-amber-500" />
            )
          }
        >
          {isLiveSearching ? "Searching Grants.gov..." : "Search federal grants"}
        </Button>
        <Button variant="secondary" disabled={isLiveSearching || !query.trim()} onClick={() => handleSearch()} icon={<Search size={15} />}>
          Search saved library
        </Button>
      </div>

      {liveError && (
        <p className="text-xs text-red-600 mt-2">
          Live search failed: {liveError}
        </p>
      )}

      <div className="flex flex-wrap gap-2 mt-3">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            disabled={isLiveSearching}
            onClick={() => {
              setQuery(s);
              handleLiveSearch(0, s);
            }}
            className="text-xs px-3 py-1 rounded-full border border-gray-200 text-gray-600 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50 transition-colors"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}
