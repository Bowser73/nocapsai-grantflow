import type { LiveOpportunity } from "./grants-gov";

// These are review prompts from source text, not eligibility decisions or match scores.
export function opportunityChecks(item: LiveOpportunity): string[] {
  const checks: string[] = [];
  const title = item.title.toLowerCase();
  if (/clinical trial required/.test(title) && !/no clinical trial required/.test(title)) {
    checks.push("Clinical trial required: confirm clinical capacity and trial requirements before pursuing this award.");
  }
  if (/research cent(er|re)|research infrastructure|research laboratory/.test(title)) {
    checks.push("Research infrastructure: this may require facilities, research staff or institutional partners beyond a community outreach project.");
  }
  if (/\bsbir\b|\bsttr\b/.test(title)) {
    checks.push("Research and development award: verify innovation, commercialization and any research-partner requirements.");
  }
  if (item.status === "forecasted") checks.push("Forecast only: watch for the final announcement before preparing a submission.");
  if (!item.eligibility.length) checks.push("Applicant eligibility has not been retrieved. Check the official announcement.");
  return checks;
}
