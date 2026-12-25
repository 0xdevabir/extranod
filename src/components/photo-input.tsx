"use client";

import { useEffect, useRef } from "react";

/** A label that opens the camera, or the photo library when `library` is set. */
export function PhotoInput({
  library = false,
  onOpen,
  onCancel,
  onFiles,
  className,
  children,
}: {
  library?: boolean;
  onOpen?: () => void;
  onCancel?: () => void;
  onFiles: (files: File[]) => void;
  className: string;
  children: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = input.current;
    if (!element || !onCancel) return;
    element.addEventListener("cancel", onCancel);
    return () => element.removeEventListener("cancel", onCancel);
  }, [onCancel]);
  return (
    <label className={`${className} cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-chalk`}>
      {children}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        {...(library ? { multiple: true } : { capture: "environment" as const })}
        onClick={onOpen}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}
