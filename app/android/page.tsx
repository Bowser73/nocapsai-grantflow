"use client";

import { useEffect, useState } from "react";
import { PLAY_SESSION_KEY } from "@/components/play-context";

export default function AndroidEntry() {
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  useEffect(() => {
    try {
      sessionStorage.setItem(PLAY_SESSION_KEY, "play");
      window.location.replace("/dashboard");
    } catch {
      setStorageUnavailable(true);
    }
  }, []);
  return <main className="p-6">{storageUnavailable ? "Enable browser storage and reopen GrantFlow." : "Opening GrantFlow…"}</main>;
}
