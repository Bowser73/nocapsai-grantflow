import type { OrgProfileSnapshot } from "@/lib/funding-scout";

// Short editable topics, not complex sentences that promise unsupported filters.
export function scoutTopics(org: OrgProfileSnapshot): string[] {
  const profile = [org.missionStatement, org.programsServices, org.targetPopulation].join(" ").toLowerCase();
  const topics: string[] = [];
  const rules: [RegExp, string][] = [
    [/school|education|classroom|literacy|student/, "education"],
    [/agricultur|farm/, "agriculture"],
    [/environment|conservation|climate/, "environment"],
    [/arts|music|museum|culture/, "arts"],
    [/opioid|substance|addiction|recovery/, "substance use prevention"],
    [/suicide/, "suicide prevention"],
    [/mental|behavioral|grief/, "mental health"],
    [/youth|children|teen/, "youth development"],
    [/veteran/, "veterans"],
    [/artificial intelligence|\bai\b/, "artificial intelligence"],
    [/technology|software|automation/, "technology"],
    [/workforce|training|employment/, "workforce development"],
    [/housing|homeless/, "housing"],
    [/food|nutrition/, "nutrition"],
  ];
  for (const [pattern, topic] of rules) if (pattern.test(profile)) topics.push(topic);
  return topics.length ? topics.slice(0, 5) : [org.orgType === "SMALL_BUSINESS" ? "small business" : "community development"];
}
