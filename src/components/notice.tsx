import { AlertIcon } from "./icons";

/** Errors and warnings: ink on white with a thick bar. Red is only for the work gate. */
export function Notice({ children, info = false, alert = false }: { children: React.ReactNode; info?: boolean; alert?: boolean }) {
  return (
    <div className={`notice ${info ? "notice-info" : ""}`} role={alert ? "alert" : undefined}>
      {!info && <AlertIcon className="mt-0.5" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
