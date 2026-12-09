import type { OrgProfileSnapshot } from "@/lib/funding-scout";
import type { LiveOpportunity } from "./grants-gov";
import { scoutTopics } from "./scout-topics";

// Explainable topic screening only; never an eligibility score. Specialized
// medical research is not a fit merely because its description mentions AI.
export function profileRelevance(item: LiveOpportunity, profile: OrgProfileSnapshot) {
  const topics = scoutTopics(profile);
  const mission = [profile.missionStatement, profile.programsServices].join(" ");
  if (!item.detailsAvailable || !item.description || item.description.startsWith("Description unavailable")) {
    return { rank: 0, reason: "Project details are missing — a profile match cannot be established yet." };
  }
  const specialized = /clinical|biomedical|therapeutic|neuroscience|genomic|parkinson|alzheimer|vision research|transplantation/i.test(item.title);
  if (specialized && !/clinical|biomedical|medical research|neuroscience|genomic/i.test(mission)) {
    return { rank: 0, reason: "Specialized medical research — that capability is not established in your profile." };
  }
  const researchAward = /research and development/i.test(item.category) || /fundamental research|foundational research|scientific discovery|basic theoretical|clinical|biomedical/i.test(item.description);
  const researchCapacity = /research and development|scientific research|clinical|biomedical|research laboratory|experimental research|\br&d\b/i.test(mission);
  if (researchAward && !researchCapacity) return { rank: 0, reason: "Research capacity needs review: this award funds research, while your profile does not establish a research program. It is not a recommended match yet." };
  const title = item.title.toLowerCase();
  const description = item.description.toLowerCase();
  const titleTopics = topics.filter(topic => title.includes(topic) || (topic === "artificial intelligence" && /\bai\b/.test(title)));
  const bodyTopics = topics.filter(topic => description.includes(topic));
  if (titleTopics.length) return { rank: 2, reason: `Profile topic in title: ${titleTopics.join(", ")}. Verify project and applicant requirements.` };
  if (bodyTopics.length) return { rank: 1, reason: `Profile topic in description: ${bodyTopics.join(", ")}. This may be an incidental mention; review project scope.` };
  return { rank: 0, reason: "No direct profile-topic connection found in the retrieved title or description." };
}
