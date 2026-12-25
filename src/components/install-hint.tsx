"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/lib/offline/store";

const KEY = "extranod-install-hint";
type InstallEvent = Event & { prompt: () => Promise<void> };

/**
 * Offered once, after an extra is safely saved. Never while something is waiting: on iPhones the
 * home screen copy has its own storage and would not see it.
 */
export function InstallHint() {
  const { boot, waiting, reachable, signedOut } = useApp();
  const [hidden, setHidden] = useState(true);
  const [install, setInstall] = useState<InstallEvent | null>(null);

  useEffect(() => {
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onInstall);
    let seen = true;
    try {
      seen = localStorage.getItem(KEY) !== null || window.matchMedia("(display-mode: standalone)").matches || !matchMedia("(pointer: coarse)").matches;
    } catch {}
    const timer = setTimeout(() => setHidden(seen));
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onInstall);
    };
  }, []);

  if (hidden || !boot?.extras.length || waiting.extras || !reachable || signedOut) return null;
  const done = () => {
    localStorage.setItem(KEY, "1");
    setHidden(true);
  };
  const apple = /iPhone|iPad/.test(navigator.userAgent);
  return (
    <aside className="mt-6 border-t border-kerb pt-4">
      <p>
        <strong>Keep ExtraNod on your home screen.</strong>{" "}
        {install ? "It opens like any other app." : apple ? "Tap Share in Safari, then Add to Home Screen." : "Open your browser's menu and choose Add to Home screen."}
      </p>
      <div className="mt-2 flex gap-2">
        {install && (
          <button className="btn" onClick={() => void install.prompt().then(done)}>
            Add it
          </button>
        )}
        <button className="btn btn-quiet" onClick={done}>
          {install ? "Not now" : "OK"}
        </button>
      </div>
    </aside>
  );
}
