"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Keeps a page about someone else's answer up to date while it is being looked at. */
export function Refresh({ everyMs }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    const timer = everyMs ? setInterval(refresh, everyMs) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      clearInterval(timer);
    };
  }, [router, everyMs]);
  return null;
}
