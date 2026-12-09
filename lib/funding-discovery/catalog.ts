export type FundingKind = "Grant" | "Grant + services" | "Technical assistance" | "Loan" | "Investment";
export interface FundingProgram {
  id: string; name: string; provider: string; kind: FundingKind;
  sourceUrl: string; additionalSource?: string; amount: string; cost: string;
  scope: "US" | "Indiana" | "Rushville" | "Worldwide";
  forProfitOnly: boolean; applicantTypes?: string[]; focus: "general" | "technology" | "disability" | "venture" | "education" | "community";
  summary: string; requirements: string[]; nextAction: string; keywords: string[];
  schedule: "freedom2026" | "shophand" | "monthly10" | "closed" | "contact" | "intake" | "nea2027" | "unconfirmed";
  timing: string; evidence: string[];
}
// Reviewed against provider pages, not grant aggregators. Do not roll old cycles
// forward automatically. Re-review terms before extending this validity window.
export const REVIEWED_ON = "2026-12-09";
export const REVIEW_EXPIRES = "2026-12-17T00:00:00Z";
export const PROGRAMS: FundingProgram[] = [
  {
    id: "nea-student-success", name: "NEA Foundation Student Success Grants", provider: "NEA Foundation", kind: "Grant", scope: "US", forProfitOnly: false, applicantTypes: ["SCHOOL", "UNIVERSITY", "INDIVIDUAL"], focus: "education",
    sourceUrl: "https://www.neafoundation.org/educator-grants-and-fellowships/student-success-grants/", amount: "Up to $5,000", cost: "Restricted project funding; confirm award agreement.",
    summary: "Supports student learning projects led by eligible public-school or public-college educators. This is not tuition aid or a grant to a commercial vendor.",
    requirements: ["Applicant must be an eligible educator and active NEA member; administrators are excluded.", "No concurrent NEA Foundation award. Most funds must support student materials or experiences.", "Electronics-only proposals, salaries, indirect costs and administration fees are excluded."],
    nextAction: "Confirm educator role and membership, prepare the learning project, and register in Fluxx by February 16 at noon EST.",
    keywords: ["education", "school", "schools", "student", "students", "teacher", "teachers", "classroom", "learning", "supplies", "equipment"],
    schedule: "nea2027", timing: "December 1, 2026–February 18, 2027; portal registration due February 16, 2027 at noon EST. Confirm final submission cutoff.",
    evidence: ["Feb. 18, 2027", "current members", "$5,000"],
  },
  {
    id: "walmart-spark-good", name: "Walmart Spark Good Local Grants", provider: "Walmart / Sam's Club", kind: "Grant", scope: "US", forProfitOnly: false, applicantTypes: ["NONPROFIT_501C3", "SCHOOL", "UNIVERSITY", "GOVERNMENT"], focus: "community",
    sourceUrl: "https://www.walmart.org/content/walmart-org/en_us/sparkgood/Join-Spark-Good/program/local-grants.html", amount: "$250–$5,000", cost: "Award terms and recognition obligations apply.",
    summary: "Community projects serving a participating facility's area, including hunger relief and education. Commercial businesses are not eligible applicants.",
    requirements: ["Eligible public charity, school, government entity, or qualifying faith-based community project; Deed verification required.", "School needs NCES identification or qualifying charity status. Match the selected facility's service area.", "One award per facility per fiscal year; confirm application limits and current guidelines."],
    nextAction: "Verify applicant status and local facility coverage, then confirm the deadline in the official portal before applying.",
    keywords: ["community", "education", "school", "schools", "nonprofit", "charity", "food", "assistance", "nutrition", "hunger", "pantry", "local", "environment"],
    schedule: "unconfirmed", timing: "Official page conflicts: it says November 30 is the final submission date but lists Cycle 3 through December 31. Current availability needs confirmation.",
    evidence: ["November 30", "December 31", "Deed"],
  },
  {
    id: "business-freedom", name: "Business Freedom Grant — 2026 Cycle 2", provider: "Darcy's Business", kind: "Grant", scope: "US", forProfitOnly: true, focus: "general",
    sourceUrl: "https://businessfreedomgrant.com/", additionalSource: "https://docs.google.com/document/d/1YilygHmrpuAB5IjZ8YwZW6Le11qqcjn38YIxereOEgs/edit",
    amount: "$1,000 cash", cost: "Free application; optional club membership earns bonus points. No purchase is required.",
    summary: "For-profit businesses, including service and digital businesses, can propose a specific growth use for the award.",
    requirements: ["Provide a clear business plan and use of funds; read the complete official rules before applying.", "One application per applicant. Existing entries remain in consideration.", "If selected, a verified business checking account is required within 30 days."],
    nextAction: "Prepare a concise $1,000 budget for software, equipment or business growth, then review the official rules and application.",
    keywords: ["small business", "startup", "technology", "AI", "automation", "software", "website", "equipment", "marketing", "growth"],
    schedule: "freedom2026", timing: "December 31, 2026, 11:59 PM EST. Winner scheduled January 15, 2027.",
    evidence: ["business freedom grant", "december 31st, 2026", "no application fee"],
  },
  {
    id: "shophand", name: "Shophand Small Business Boost Grant", provider: "Shophand", kind: "Grant + services", scope: "US", forProfitOnly: true, focus: "general",
    sourceUrl: "https://www.shophand.com/small-business-boost-grant", amount: "$2,500 cash + $2,500 services", cost: "Free application available; paid application support is optional. Check current selection preferences.",
    summary: "Supports an operating small business with a concrete technology or operational challenge. The full $5,000 is not cash.",
    requirements: ["Operating U.S. for-profit; fewer than 50 employees and under $5 million annual revenue.", "Confirm required social follows and current selection preferences.", "Check prior-cycle application status before entering another cycle."],
    nextAction: "Review your existing application first. For a new cycle, identify the operational issue and how outside support would help.",
    keywords: ["small business", "technology", "AI", "automation", "software", "operations", "marketing", "growth"],
    schedule: "shophand", timing: "Published recurring schedule: December 1–May 31 and June 1–November 30. Confirm the cycle on the form.",
    evidence: ["applications are open", "may 31", "november 30", "free application"],
  },
  {
    id: "awesome-disability", name: "Awesome Foundation — Disability project grant", provider: "Awesome Foundation Disability chapter", kind: "Grant", scope: "Worldwide", forProfitOnly: false, focus: "disability",
    sourceUrl: "https://www.awesomefoundation.org/en/chapters/disability", amount: "$1,000 project grant", cost: "No repayment or equity; verify the form before submitting.",
    summary: "Companies may apply for a specific project benefiting disabled people. General business growth alone is not the purpose.",
    requirements: ["Define a real disability-benefit project and meaningful involvement of disabled people.", "English application; no personal medical bills or household expenses.", "No assumption is made about the owner's disability or identity."],
    nextAction: "Only pursue if you can describe a genuine accessibility project, beneficiaries, leadership and $1,000 project budget.",
    keywords: ["accessibility", "disability", "inclusion", "technology", "software", "community", "AI"],
    schedule: "monthly10", timing: "Applications accepted on days 1–10 each month. Cutoff timezone is not stated; confirm with the source.",
    evidence: ["1st through the 10th", "companies", "benefit disabled people"],
  },
  {
    id: "rushville-loan", name: "Rushville Small Business Development Loan Program", provider: "Rush County ECDC / City of Rushville", kind: "Loan", scope: "Rushville", forProfitOnly: true, focus: "general",
    sourceUrl: "https://www.rushcountybiz.com/funding/local-resources/", additionalSource: "https://www.aracities.org/loan", amount: "Amount and rate: confirm with administrator", cost: "Repayable financing. Current fees, collateral and repayment terms need confirmation.",
    summary: "Local business expansion and job creation/retention financing. Federal grant funding to the program does not make this a grant to the business.",
    requirements: ["Business located or locating within Rushville city limits; service area alone is insufficient.", "Program lists 50 or fewer new employees and projected annual gross revenue below $1 million.", "Confirm current funds, underwriting and job-related requirements with ECDC."],
    nextAction: "Ask the administrator whether funds are available for your business address and project before preparing loan paperwork.",
    keywords: ["Rushville", "Rush County", "Indiana", "rural", "small business", "working capital", "expansion", "jobs", "technology"],
    schedule: "contact", timing: "Listed by the local administrator; no current application deadline or funding balance published.",
    evidence: ["microloan program", "city of rushville", "less than $1 million"],
  },
  {
    id: "elevate", name: "Elevate Ventures investment intake", provider: "Elevate Ventures", kind: "Investment", scope: "Indiana", forProfitOnly: true, focus: "venture",
    sourceUrl: "https://apply.elevateventures.com/", additionalSource: "https://elevateventures.com/resource/pre-seed-fund/", amount: "Pre-seed program describes $20,000–$100,000; not a grant", cost: "Investment may involve a convertible note, interest and future dilution. Review actual terms.",
    summary: "Indiana investment route for an innovation-led, high-growth company. A scalable software product is a different case from general consulting services.",
    requirements: ["Indiana headquarters, 500 or fewer employees, high-growth business model.", "Pre-seed review requires sponsorship, a pitch and evidence for a large addressable market.", "Confirm willingness to accept investment terms and whether the product is ready."],
    nextAction: "Assess your product as a scalable business; prepare traction, market, use-of-capital and investor-readiness evidence before applying.",
    keywords: ["Indiana", "startup", "AI", "software", "technology", "venture", "investment", "pitch", "product", "capital"],
    schedule: "intake", timing: "Investment submission form is published; no deadline shown. Investment is not guaranteed.",
    evidence: ["apply for investment", "headquartered in indiana", "high-growth"],
  },
  {
    id: "intap", name: "Indiana Technical Assistance Program (INTAP)", provider: "Indiana SBDC", kind: "Technical assistance", scope: "Indiana", forProfitOnly: true, focus: "technology",
    sourceUrl: "https://www.in.gov/isbdc/programs/INTAP", amount: "Up to $15,000 paid to an outside vendor", cost: "50% matching funds strongly suggested; not cash paid to your business.",
    summary: "Technical work such as app development can fit; routine website marketing, advertising and internal work are excluded.",
    requirements: ["Indiana headquarters, for-profit status and Indiana SBDC client relationship.", "One outside Indiana vendor and a proposal; cannot pay your own company to do the work.", "Confirm past award limits and current terms when a new cycle is announced."],
    nextAction: "Watch for a newly announced cycle. Prepare a scoped project requiring expertise outside your company.",
    keywords: ["Indiana", "technology", "AI", "automation", "software", "app", "development", "technical assistance", "vendor"],
    schedule: "closed", timing: "2026 application deadline was February 18. July–December dates are project delivery dates, not an application window. New cycle unverified.",
    evidence: ["2026 application", "february 18", "outside your company"],
  },
  {
    id: "verizon", name: "Verizon Small Business Digital Ready", provider: "Verizon / LISC", kind: "Grant", scope: "US", forProfitOnly: true, focus: "general",
    sourceUrl: "https://digitalready.verizonwireless.com/funding", amount: "$10,000 announced for 2027", cost: "Previous application and training were free; confirm next-cycle rules.",
    summary: "Current funding page says no application is open. Existing 2026 applications should be tracked rather than duplicated.",
    requirements: ["Review eligibility and training requirements when the new round opens.", "Existing 2026 applicants: official page gives a final decision date no later than January 12, 2027."],
    nextAction: "Check your existing application and official updates. Do not submit a duplicate or assume the 2027 application is open.",
    keywords: ["small business", "digital", "technology", "software", "training", "growth", "Verizon", "LISC"],
    schedule: "closed", timing: "No current application; 2027 dates not announced on the funding page.",
    evidence: ["not currently an open", "2027", "january 12, 2027"],
  },
];
