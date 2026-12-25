"use client";

import { useEffect } from "react";

/** Lets the app open without signal. Browsers only allow this over https or on localhost, and it stays out of development. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID}`).catch(() => {});
  }, []);
  return null;
}
