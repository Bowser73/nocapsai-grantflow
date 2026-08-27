"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Bookmark, XCircle, ShieldOff, HelpCircle } from "lucide-react";

/**
 * Review Inbox actions for one GrantOrgMatch. Intentionally has NO "Submit" action
 * anywhere — scouting/review only discovers, scores, and tracks review decisions.
 * Human approval and the actual application submission flow live entirely outside
 * this component, in the existing grant application pages.
 */
export function ReviewMatchActions({ matchId }: { matchId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);

  async function sendDecision(body: Record<string, string>, key: string) {
    setPending(key);
    try {
      const res = await fetch(`/api/scout/matches/${matchId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-2 mt-3">
      <Button
        size="sm"
        variant="primary"
        icon={<Bookmark size={14} />}
        loading={pending === "save"}
        onClick={() => sendDecision({ reviewDecision: "APPROVED" }, "save")}
      >
        Save / Track
      </Button>
      <Button
        size="sm"
        variant="secondary"
        icon={<HelpCircle size={14} />}
        loading={pending === "research"}
        onClick={() => sendDecision({ reviewDecision: "NEEDS_RESEARCH" }, "research")}
      >
        Needs Research
      </Button>
      <Button
        size="sm"
        variant="secondary"
        icon={<XCircle size={14} />}
        loading={pending === "ignore"}
        onClick={() => sendDecision({ reviewDecision: "REJECTED" }, "ignore")}
      >
        Ignore
      </Button>
      <Button
        size="sm"
        variant="danger"
        icon={<ShieldOff size={14} />}
        loading={pending === "not-eligible"}
        onClick={() => sendDecision({ eligibilityStatus: "NOT_ELIGIBLE" }, "not-eligible")}
      >
        Mark Not Eligible
      </Button>
    </div>
  );
}
