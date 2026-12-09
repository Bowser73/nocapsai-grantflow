import type { LiveOpportunity } from "./grants-gov";
import { searchTerms } from "./query";

// Rank only retrieved records. Never discard provider matches or infer eligibility.
const normalize = (value: string) => value.toLowerCase()
  .replace(/\bartificial intelligence\b/g, "ai")
  .replace(/\btechnologies\b/g, "technology")
  .replace(/\bschools\b/g, "school")
  .replace(/\bstudents\b/g, "student")
  .replace(/\bnon-profits?\b/g, "nonprofit");
export function queryRelevance(item: LiveOpportunity, query: string) {
  const terms = searchTerms(normalize(query));
  const title = normalize(item.title);
  const body = normalize(item.description);
  const contains = (value: string, term: string) => value.split(/[^\p{L}\p{N}]+/u).includes(term);
  const titleCount = terms.filter(t => contains(title,t)).length;
  if (terms.length && titleCount === terms.length) return { rank: 3, reason: "Search topic appears in the title — eligibility still needs review." };
  if (titleCount) return { rank: 2, reason: "Part of your search appears in the title — review the full project scope." };
  if (terms.some(t => contains(body,t))) return { rank: 1, reason: "Search topic appears in the description — it may be an incidental mention." };
  return { rank: 0, reason: "Returned by the funding source; a topic connection is not clear from the retrieved details." };
}
