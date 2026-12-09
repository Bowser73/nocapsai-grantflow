"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Topbar } from "@/components/ui/topbar";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[DashboardError]", error);
  }, [error]);

  const isDatabaseError =
    error.message.includes("Can't reach database server") ||
    error.message.includes("Error querying the database");

  return (
    <div>
      <Topbar title="GrantFlow AI" />
      <div className="p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <div className="flex-1">
              <h2 className="text-sm font-semibold text-amber-900">
                {isDatabaseError ? "Database connection unavailable" : "Something went wrong"}
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-amber-800">
                {isDatabaseError
                  ? "GrantFlow AI is running, but it cannot reach the configured database right now. Check the database connection settings or network access, then try again."
                  : "This page could not finish loading. Try again, and check the server logs if the problem continues."}
              </p>
              <div className="mt-4">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={<RotateCcw size={14} />}
                  onClick={reset}
                >
                  Try Again
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
