import type { OrgProfileSnapshot } from "@/lib/funding-scout";
import type { LiveOpportunity } from "./grants-gov";
import { scoutTopics } from "./scout-topics";

// Explainable topic screening only; never an eligibility score. Specialized
// medical research is not a fit merely because its description mentions AI.
export function profileRelevance(item: LiveOpportunity, profile: OrgProfileSnapshot) {
  const topics = scoutTopics(profile);
  const mission = [profile.missionStatement, profile.programsServices].join(" ");
  const specialized = /clinical|biomedical|therapeutic|neuroscience|genomic|parkinson|alzheimer|vision research|transplantation/i.test(item.title);
  if (specialized && !/clinical|biomedical|medical research|neuroscience|genomic/i.test(mission)) {
    return { rank: 0, reason: "Specialized medical research — that capability is not established in your profile." };
  }
  const title = item.title.toLowerCase();
  const description = item.description.toLowerCase();
  const titleTopics = topics.filter(topic => title.includes(topic));
  const bodyTopics = topics.filter(topic => description.includes(topic));
  if (titleTopics.length) return { rank: 2, reason: `Profile topic in title: ${titleTopics.join(", ")}. Verify project and applicant requirements.` };
  if (bodyTopics.length) return { rank: 1, reason: `Profile topic in description: ${bodyTopics.join(", ")}. This may be an incidental mention; review project scope.` };
  return { rank: 0, reason: "No direct profile-topic connection found in the retrieved title or description." };
}
