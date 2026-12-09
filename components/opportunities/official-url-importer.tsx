"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Link2, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea, Select } from "@/components/ui/input";

type VerificationStatus =
  | "UNVERIFIED"
  | "OFFICIAL_SOURCE_RETRIEVED"
  | "NEEDS_MANUAL_REVIEW"
  | "VERIFIED_BY_USER"
  | "CLOSED"
  | "ARCHIVED";

type SaveAction = "INTERESTED" | "RESEARCHING" | "WATCHLIST" | "START_APPLICATION";

interface ImportDraft {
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
  saveAction?: SaveAction;
}

const NOT_STATED = "Not stated on retrieved source";

const STATUS_OPTIONS: { value: VerificationStatus; label: string }[] = [
  { value: "OFFICIAL_SOURCE_RETRIEVED", label: "Official source retrieved" },
  { value: "NEEDS_MANUAL_REVIEW", label: "Needs manual review" },
  { value: "VERIFIED_BY_USER", label: "Verified by user" },
  { value: "UNVERIFIED", label: "Unverified" },
  { value: "CLOSED", label: "Closed" },
  { value: "ARCHIVED", label: "Archived" },
];

const SAVE_OPTIONS: { value: SaveAction; label: string }[] = [
  { value: "RESEARCHING", label: "Save to Researching" },
  { value: "INTERESTED", label: "Save to Interested" },
  { value: "WATCHLIST", label: "Add to Watchlist" },
  { value: "START_APPLICATION", label: "Start Application" },
];

function splitLines(value: string): string[] {
  return value
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function joinList(value: string[]): string {
  return value.join("\n");
}

function updateDraft<K extends keyof ImportDraft>(
  draft: ImportDraft,
  key: K,
  value: ImportDraft[K]
): ImportDraft {
  return { ...draft, [key]: value };
}

export function OfficialUrlImporter() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ id: string; title: string; funder: string } | null>(null);

  async function preview() {
    setLoading(true);
    setError(null);
    setDuplicate(null);
    try {
      const res = await fetch("/api/opportunities/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", url }),
      });
      const json = (await res.json()) as { draft?: ImportDraft; error?: string };
      if (!res.ok || !json.draft) throw new Error(json.error ?? "Import failed.");
      setDraft({ ...json.draft, saveAction: "RESEARCHING" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setLoading(false);
    }
  }

  async function save(force = false) {
    if (!draft) return;
    setSaving(true);
    setError(null);
    setDuplicate(null);
    try {
      const res = await fetch("/api/opportunities/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", draft, force }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: { id: string; applicationId?: string | null };
        duplicate?: { id: string; title: string; funder: string };
        error?: string;
      };
      if (res.status === 409 && json.duplicate) {
        setDuplicate(json.duplicate);
        setError(json.error ?? "Likely duplicate opportunity found.");
        return;
      }
      if (!res.ok || !json.success || !json.data) throw new Error(json.error ?? "Save failed.");
      router.push(json.data.applicationId ? `/grants/${json.data.applicationId}/apply` : `/grants/${json.data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  const canSave =
    !!draft &&
    draft.title.trim().length >= 2 &&
    draft.funder.trim().length >= 2 &&
    draft.description.trim().length >= 10 &&
    draft.sourceUrl.startsWith("https://");

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Link2 size={17} className="text-brand-600" />
          <CardTitle>Import from Official URL</CardTitle>
        </div>
        <span className="text-xs text-gray-400 font-normal">
          Retrieves a funder page for review. Missing fields stay marked as not stated.
        </span>
      </CardHeader>

      <div className="space-y-4">
        <div className="flex gap-2">
          <Input
            label="Official grant or foundation page URL"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://..."
          />
          <div className="flex items-end">
            <Button
              type="button"
              onClick={preview}
              disabled={!url.trim() || loading}
              icon={loading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            >
              {loading ? "Importing..." : "Import"}
            </Button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {duplicate && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <p className="font-medium">Possible duplicate: {duplicate.title}</p>
            <p className="text-xs mt-0.5">{duplicate.funder}</p>
            <div className="mt-2 flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => router.push(`/grants/${duplicate.id}`)}>
                Open Existing
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => save(true)}>
                Save Anyway
              </Button>
            </div>
          </div>
        )}

        {draft && (
          <div className="space-y-4 border-t border-gray-100 pt-4">
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>
                Retrieved page data is not fully verified. Review every field, keep unknowns as
                &quot;{NOT_STATED}&quot;, and mark Verified by user only after you confirm the source.
              </span>
            </div>

            {draft.extractionWarnings.length > 0 && (
              <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
                <p className="text-xs font-semibold text-gray-600">Extraction warnings</p>
                <ul className="mt-1 list-disc pl-4 text-xs text-gray-500">
                  {draft.extractionWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <Input label="Opportunity title" value={draft.title} onChange={(e) => setDraft(updateDraft(draft, "title", e.target.value))} />
              <Input label="Funder" value={draft.funder} onChange={(e) => setDraft(updateDraft(draft, "funder", e.target.value))} />
            </div>
            <Input label="Program name" value={draft.programName} onChange={(e) => setDraft(updateDraft(draft, "programName", e.target.value))} />
            <Textarea label="Description" rows={3} value={draft.description} onChange={(e) => setDraft(updateDraft(draft, "description", e.target.value))} />

            <div className="grid grid-cols-2 gap-4">
              <Textarea label="Geographic eligibility" rows={2} value={draft.geographicEligibility} onChange={(e) => setDraft(updateDraft(draft, "geographicEligibility", e.target.value))} />
              <Textarea label="Applicant eligibility" rows={2} value={draft.applicantEligibility} onChange={(e) => setDraft(updateDraft(draft, "applicantEligibility", e.target.value))} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Input label="Funding minimum" type="number" value={draft.fundingMin ?? ""} onChange={(e) => setDraft(updateDraft(draft, "fundingMin", e.target.value ? Number(e.target.value) : null))} />
              <Input label="Funding maximum" type="number" value={draft.fundingMax ?? ""} onChange={(e) => setDraft(updateDraft(draft, "fundingMax", e.target.value ? Number(e.target.value) : null))} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Input label="Interest-form deadline" value={draft.interestDeadline} onChange={(e) => setDraft(updateDraft(draft, "interestDeadline", e.target.value))} />
              <Input label="Full-application deadline" value={draft.applicationDeadline} onChange={(e) => setDraft(updateDraft(draft, "applicationDeadline", e.target.value))} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Textarea label="Focus areas" rows={3} value={joinList(draft.focusAreas)} onChange={(e) => setDraft(updateDraft(draft, "focusAreas", splitLines(e.target.value)))} />
              <Textarea label="Required documents" rows={3} value={joinList(draft.requiredDocuments)} onChange={(e) => setDraft(updateDraft(draft, "requiredDocuments", splitLines(e.target.value)))} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Input label="Official application URL" value={draft.officialApplicationUrl} onChange={(e) => setDraft(updateDraft(draft, "officialApplicationUrl", e.target.value))} />
              <Input label="Contact information" value={draft.contactInformation} onChange={(e) => setDraft(updateDraft(draft, "contactInformation", e.target.value))} />
            </div>

            <Textarea label="Recommended request (AI suggestion only)" rows={2} value={draft.recommendedRequest} onChange={(e) => setDraft(updateDraft(draft, "recommendedRequest", e.target.value))} />

            <div className="grid grid-cols-3 gap-4">
              <Select
                label="Verification status"
                value={draft.verificationStatus}
                options={STATUS_OPTIONS}
                onChange={(e) => setDraft(updateDraft(draft, "verificationStatus", e.target.value as VerificationStatus))}
              />
              <Select
                label="Save action"
                value={draft.saveAction ?? "RESEARCHING"}
                options={SAVE_OPTIONS}
                onChange={(e) => setDraft(updateDraft(draft, "saveAction", e.target.value as SaveAction))}
              />
              <Input label="Date checked" value={new Date(draft.dateChecked).toLocaleDateString()} readOnly />
            </div>

            <div className="flex items-center justify-between border-t border-gray-100 pt-3">
              <a href={draft.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-brand-600 hover:underline">
                <ExternalLink size={12} />
                Open source
              </a>
              <Button
                type="button"
                onClick={() => save(false)}
                disabled={!canSave || saving}
                icon={saving ? <Loader2 size={15} className="animate-spin" /> : draft.saveAction === "START_APPLICATION" ? <CheckCircle2 size={15} /> : <Save size={15} />}
              >
                {saving ? "Saving..." : draft.saveAction === "START_APPLICATION" ? "Save and Start Application" : "Save Opportunity"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
