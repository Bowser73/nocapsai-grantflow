import type { Prisma } from "@prisma/client";

const FILLER = new Set("find show me search for a an the and or of to in with grants grant funding opportunities opportunity programs program nonprofit nonprofits federal please".split(" "));
export function searchTerms(query: string): string[] {
  return Array.from(new Set((query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => word.length > 1 && !FILLER.has(word)))).slice(0, 16);
}

// Library matching is token-based across fields, not a whole-sentence substring.
export function librarySearchWhere(query: string): Prisma.GrantOpportunityWhereInput {
  const terms = searchTerms(query);
  return {
    isActive: true,
    ...(terms.length ? { OR: terms.flatMap((term) => [
      { title: { contains: term, mode: "insensitive" as const } },
      { funder: { contains: term, mode: "insensitive" as const } },
      { description: { contains: term, mode: "insensitive" as const } },
      { category: { contains: term, mode: "insensitive" as const } },
      { focusAreas: { has: term } },
    ]) } : {}),
  };
}

export const APPLICANT_FILTERS = {
  all: { label: "All applicant types", codes: "" },
  nonprofit: { label: "501(c)(3) nonprofits", codes: "12|99" },
  otherNonprofit: { label: "Other nonprofits", codes: "13|99" },
  business: { label: "Small businesses / for-profit", codes: "22|23|99" },
  school: { label: "School districts", codes: "05|99" },
  university: { label: "Colleges and universities", codes: "06|20|99" },
  government: { label: "State and local government", codes: "00|01|02|04|99" },
  tribal: { label: "Tribal organizations", codes: "07|11|99" },
  individual: { label: "Individuals", codes: "21|99" },
} as const;
export type ApplicantFilter = keyof typeof APPLICANT_FILTERS;
export function applicantFilterForOrg(orgType?: string | null): ApplicantFilter {
  if (orgType === "SMALL_BUSINESS") return "business";
  if (orgType === "NONPROFIT_501C3") return "nonprofit";
  if (orgType === "NONPROFIT_OTHER" || orgType === "NONPROFIT_501C4") return "otherNonprofit";
  if (orgType === "INDIVIDUAL") return "individual";
  if (orgType === "SCHOOL") return "school";
  if (orgType === "UNIVERSITY") return "university";
  if (orgType === "GOVERNMENT") return "government";
  return "all";
}
export function isApplicantFilter(value: unknown): value is ApplicantFilter {
  return typeof value === "string" && Object.hasOwn(APPLICANT_FILTERS, value);
}
