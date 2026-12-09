import dns from "node:dns/promises";
import net from "node:net";

export type VerificationStatus =
  | "UNVERIFIED"
  | "OFFICIAL_SOURCE_RETRIEVED"
  | "NEEDS_MANUAL_REVIEW"
  | "VERIFIED_BY_USER"
  | "CLOSED"
  | "ARCHIVED";

export interface ImportedOpportunityDraft {
  title: string;
  funder: string;
  programName: string;
  description: string;
  geographicEligibility: string;
  applicantEligibility: string;
  fundingMin: number | null;
  fundingMax: number | null;
  recommendedRequest: string;
  interestDeadline: string;
  applicationDeadline: string;
  applicationStages: string[];
  focusAreas: string[];
  requiredDocuments: string[];
  officialApplicationUrl: string;
  contactInformation: string;
  sourceUrl: string;
  dateChecked: string;
  verificationStatus: VerificationStatus;
  extractionWarnings: string[];
}

export class ImportValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportValidationError";
  }
}

const NOT_STATED = "Not stated on retrieved source";
const MAX_HTML_BYTES = 1_500_000;

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part))) return false;
  const [a, b] = parts;
  return (
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a === 0
  );
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host === "metadata.google.internal"
  );
}

function isPrivateAddress(address: string): boolean {
  if (net.isIP(address) === 4) return isPrivateIpv4(address);
  if (net.isIP(address) === 6) {
    const lower = address.toLowerCase();
    return lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:");
  }
  return false;
}

export function normalizeOfficialUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new ImportValidationError("Enter a valid HTTPS URL.");
  }

  if (url.protocol !== "https:") {
    throw new ImportValidationError("Official source imports require an HTTPS URL.");
  }
  if (url.username || url.password) {
    throw new ImportValidationError("URLs with embedded credentials are not allowed.");
  }
  if (isBlockedHostname(url.hostname) || isPrivateAddress(url.hostname)) {
    throw new ImportValidationError("Local, private, or internal URLs cannot be imported.");
  }
  return url;
}

export async function assertPublicOfficialUrl(url: URL): Promise<void> {
  const records = await dns.lookup(url.hostname, { all: true, verbatim: true });
  if (records.length === 0 || records.some((record) => isPrivateAddress(record.address))) {
    throw new ImportValidationError("This URL resolves to a local, private, or internal address.");
  }
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function cleanText(value: string): string {
  return decodeHtmlEntities(value)
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(html: string): string {
  return cleanText(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  );
}

function firstMatch(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const value = match?.[1] ? cleanText(match[1]) : "";
    if (value) return value.slice(0, 800);
  }
  return NOT_STATED;
}

function pageTitle(html: string): string {
  return firstMatch(html, [
    /<h1[^>]*>([\s\S]{3,300}?)<\/h1>/i,
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<title[^>]*>([\s\S]{3,300}?)<\/title>/i,
  ]);
}

function metaDescription(html: string, text: string): string {
  const meta = firstMatch(html, [
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["'][^>]*>/i,
  ]);
  if (meta !== NOT_STATED) return meta;
  const sentence = text.match(/[^.!?]*(grant|fund|foundation|application|award)[^.!?]*[.!?]/i)?.[0];
  return sentence ? cleanText(sentence).slice(0, 1200) : NOT_STATED;
}

function parseMoney(value: string | undefined): number | null {
  if (!value) return null;
  const amount = Number(value.replace(/[$,]/g, ""));
  return Number.isFinite(amount) ? amount : null;
}

function extractMoneyRange(text: string): { min: number | null; max: number | null } {
  const range = text.match(/\$([0-9][0-9,]*(?:\.\d+)?)\s*(?:-|to|through|and)\s*\$([0-9][0-9,]*(?:\.\d+)?)/i);
  if (range) return { min: parseMoney(range[1]), max: parseMoney(range[2]) };
  const upTo = text.match(/(?:up to|maximum|not exceed|award ceiling)\s*\$([0-9][0-9,]*(?:\.\d+)?)/i);
  if (upTo) return { min: null, max: parseMoney(upTo[1]) };
  const atLeast = text.match(/(?:minimum|at least|award floor)\s*\$([0-9][0-9,]*(?:\.\d+)?)/i);
  if (atLeast) return { min: parseMoney(atLeast[1]), max: null };
  return { min: null, max: null };
}

function extractList(text: string, terms: string[], fallback: string[] = []): string[] {
  const found = terms.filter((term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text));
  return Array.from(new Set([...fallback, ...found])).slice(0, 8);
}

function extractApplicationUrl(html: string, baseUrl: URL): string {
  const links = Array.from(html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi));
  for (const [, href, labelHtml] of links) {
    const label = stripHtml(labelHtml);
    if (!/(apply|application|guidelines|grant portal|submittable)/i.test(label)) continue;
    try {
      const linked = new URL(href, baseUrl);
      if (linked.protocol === "https:") return linked.toString();
    } catch {
      continue;
    }
  }
  return NOT_STATED;
}

function buildWarnings(draft: Omit<ImportedOpportunityDraft, "extractionWarnings">): string[] {
  const warnings: string[] = [];
  const required: Array<[keyof typeof draft, string]> = [
    ["title", "Opportunity title was not clearly stated."],
    ["funder", "Funder was not clearly stated."],
    ["description", "Description was not clearly stated."],
    ["geographicEligibility", "Geographic eligibility was not clearly stated."],
    ["applicantEligibility", "Applicant eligibility was not clearly stated."],
    ["applicationDeadline", "Full-application deadline was not clearly stated."],
    ["officialApplicationUrl", "Official application URL was not clearly stated."],
  ];
  for (const [key, warning] of required) {
    if (draft[key] === NOT_STATED || draft[key] === "") warnings.push(warning);
  }
  if (draft.fundingMin == null && draft.fundingMax == null) {
    warnings.push("Funding range was not clearly stated.");
  }
  return warnings;
}

export function extractOpportunityFromHtml(html: string, sourceUrl: string, checkedAt = new Date()): ImportedOpportunityDraft {
  const url = normalizeOfficialUrl(sourceUrl);
  const text = stripHtml(html);
  const money = extractMoneyRange(text);
  const title = pageTitle(html);
  const funder =
    firstMatch(html, [/property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i]) !== NOT_STATED
      ? firstMatch(html, [/property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i])
      : url.hostname.replace(/^www\./, "");

  const draftWithoutWarnings = {
    title,
    funder,
    programName: firstMatch(text, [/(?:program|fund|initiative):\s*([^.;]{3,160})/i]),
    description: metaDescription(html, text),
    geographicEligibility: firstMatch(text, [
      /(?:geographic eligibility|service area|eligible communities|eligible counties)[:\s]+([^.;]{3,260})/i,
      /((?:Shelby County|Indiana|central Indiana|county residents)[^.;]{0,220})/i,
    ]),
    applicantEligibility: firstMatch(text, [
      /(?:eligible applicants|applicant eligibility|who may apply|eligibility)[:\s]+([^.;]{3,360})/i,
      /((?:501\(c\)\(3\)|nonprofit|non-profit|public charity|charitable organization)[^.;]{0,260})/i,
    ]),
    fundingMin: money.min,
    fundingMax: money.max,
    recommendedRequest: "AI suggestion only: review the funder's stated range and your project budget before choosing a request amount.",
    interestDeadline: firstMatch(text, [/(?:letter of interest|loi|interest form)[^.;]{0,80}(?:deadline|due)[:\s]+([^.;]{3,120})/i]),
    applicationDeadline: firstMatch(text, [/(?:application deadline|deadline|applications due|due date)[:\s]+([^.;]{3,120})/i]),
    applicationStages: extractList(text, ["letter of interest", "LOI", "invitation", "full application", "site visit", "board review"]),
    focusAreas: extractList(text, ["mental health", "suicide prevention", "community outreach", "education", "youth", "families", "veterans", "human services"]),
    requiredDocuments: extractList(text, ["IRS determination letter", "budget", "board list", "financial statements", "letters of support", "project narrative"]),
    officialApplicationUrl: extractApplicationUrl(html, url),
    contactInformation: firstMatch(text, [
      /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i,
      /(?:contact|questions)[:\s]+([^.;]{3,220})/i,
    ]),
    sourceUrl: url.toString(),
    dateChecked: checkedAt.toISOString(),
    verificationStatus: "OFFICIAL_SOURCE_RETRIEVED" as VerificationStatus,
  };

  return {
    ...draftWithoutWarnings,
    extractionWarnings: buildWarnings(draftWithoutWarnings),
  };
}

const MAX_REDIRECTS = 5;

async function fetchWithSafeRedirects(startUrl: URL): Promise<Response> {
  let currentUrl = startUrl;
  const signal = AbortSignal.timeout(12_000);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicOfficialUrl(currentUrl);
    const response = await fetch(currentUrl.toString(), {
      redirect: "manual",
      signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "GrantFlowAI-OfficialSourceImporter/1.0",
      },
    });
    if (response.status < 300 || response.status >= 400) return response;
    if (hop === MAX_REDIRECTS) break;
    const location = response.headers.get("location");
    if (!location) throw new ImportValidationError("Redirect response had no Location header.");
    try {
      currentUrl = normalizeOfficialUrl(new URL(location, currentUrl.toString()).toString());
    } catch {
      throw new ImportValidationError("Redirect URL is invalid.");
    }
  }
  throw new ImportValidationError("Too many redirects for this URL.");
}

export async function fetchOfficialOpportunity(urlText: string): Promise<ImportedOpportunityDraft> {
  const url = normalizeOfficialUrl(urlText);
  const response = await fetchWithSafeRedirects(url);

  if (!response.ok) {
    throw new ImportValidationError(`The official source could not be retrieved (${response.status}).`);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
    throw new ImportValidationError("This source is not an HTML page GrantFlow can review yet.");
  }

  const body = await response.text();
  if (body.length > MAX_HTML_BYTES) {
    throw new ImportValidationError("This page is too large to import safely.");
  }
  const finalUrl = normalizeOfficialUrl(response.url || url.toString()).toString();
  return extractOpportunityFromHtml(body, finalUrl);
}

export function normalizeDuplicateKey(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Read-only source evidence for discovery; no AI calls and no database writes. */
export async function fetchOfficialPage(urlText: string) {
  const url = normalizeOfficialUrl(urlText);
  const response = await fetchWithSafeRedirects(url);
  if (!response.ok) throw new ImportValidationError(`Source returned HTTP ${response.status}.`);
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('text/html') && !type.includes('application/xhtml')) throw new ImportValidationError('Source is not an HTML page.');
  const reader = response.body?.getReader();
  if (!reader) throw new ImportValidationError('Source returned no content.');
  const decoder = new TextDecoder();
  let html = '', bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 3_000_000) throw new ImportValidationError('Source page exceeds the size limit.');
      html += decoder.decode(value, {stream:true});
    }
    html += decoder.decode();
  } finally { await reader.cancel(); }
  return parseOfficialPage(html, response.url || url.toString());
}

export function parseOfficialPage(html: string, url: string) {
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? html;
  const content = main.replace(/<(nav|header|footer)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
  return { title: stripHtml(pageTitle(html)), text: stripHtml(content), links: extractFundingLinks(content, url), url, checkedAt: new Date().toISOString() };
}

/** Same-host links from source HTML only; no guessed URLs or external crawling. */
export function extractFundingLinks(html: string, base: string) {
  const origin = new URL(base);
  const links = new Map<string, {title: string; url: string}>();
  const visible = html.replace(/<(script|style|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  for (const match of visible.matchAll(/(<a\b(?:[^>"']|"[^"]*"|'[^']*')*>)([\s\S]*?)<\/a>/gi)) {
    try {
      const href = match[1].match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2];
      if (!href) continue;
      const url = normalizeOfficialUrl(new URL(decodeHtmlEntities(href), origin).href);
      url.hash = "";
      const title = stripHtml(match[2]).trim();
      if (url.hostname !== origin.hostname || url.href === origin.href || !title || title.length > 220) continue;
      if (/\.(pdf|docx?|xlsx?|zip)$/i.test(url.pathname)) continue;
      if (/\b(donate|login|log in|privacy|contact|newsletter|grantees?|grant resources|sign up|funding alerts|subscribe|subscription)\b/i.test(title)) continue;
      if (/email-subscriptions|newsletter|grantee|grant-resources|awarded-grants|grant-process|stories|\/news\/|\/blog\//i.test(url.pathname)) continue;
      if (!/grant|funding|fellowship|scholarship|solicitation|opportunit/i.test(title + " " + url.pathname)) continue;
      links.set(url.href, {title, url: url.href});
    } catch { /* invalid/non-public links are not candidates */ }
  }
  return [...links.values()].slice(0, 40);
}
