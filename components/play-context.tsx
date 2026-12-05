"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export const PLAY_SESSION_KEY = "grantflow_platform";
const PlayMode = createContext<boolean | null>(null);

export function PlayContext({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      setActive(location.pathname === "/android" || sessionStorage.getItem(PLAY_SESSION_KEY) === "play");
    } catch {
      setActive(true);
    }
  }, []);
  return <PlayMode.Provider value={active}>{children}</PlayMode.Provider>;
}

export const usePlayContext = () => useContext(PlayMode);

export function WebOffer({ children, playFallback = null }: { children: ReactNode; playFallback?: ReactNode }) {
  const play = usePlayContext();
  if (play === null) return null;
  return play ? playFallback : children;
}
