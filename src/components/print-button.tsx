"use client";

import { PrintIcon } from "./icons";

export function PrintButton({ main = false }: { main?: boolean }) {
  return (
    <button className={`btn w-full ${main ? "btn-main" : ""}`} onClick={() => window.print()}>
      <PrintIcon /> Print or save as PDF
    </button>
  );
}
