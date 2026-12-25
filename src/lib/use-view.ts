import { useSyncExternalStore } from "react";

export type View = { name: string; extraId: string | null };

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  if (!listeners.size) window.addEventListener("popstate", notify);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("popstate", notify);
  };
}

/** Which screen of the capture page is open. Kept in the address, so Back and reload work without signal. */
export function useView(): View {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  const params = new URLSearchParams(search);
  return { name: params.get("v") ?? "home", extraId: params.get("x") };
}

export function go(name: string, extraId?: string | null, { replace = false } = {}): void {
  const params = new URLSearchParams();
  if (name !== "home") params.set("v", name);
  if (extraId) params.set("x", extraId);
  const url = params.size ? `/app?${params}` : "/app";
  if (replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  notify();
  window.scrollTo(0, 0);
}
