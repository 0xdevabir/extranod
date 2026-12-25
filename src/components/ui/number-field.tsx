"use client";

import { useState } from "react";
import type { Parsed } from "@/lib/money";
import { Field } from "./field";

/** A box for a number that is kept exactly as typed. Reports null while the text can't be read as a number. */
export function NumberField({
  value,
  onChange,
  parse,
  format,
  ...field
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  parse: (text: string) => Parsed;
  format: (value: number) => string;
} & Omit<React.ComponentProps<typeof Field>, "value" | "onChange" | "error">) {
  const [text, setText] = useState(value === null ? "" : format(value));
  const [touched, setTouched] = useState(false);
  const parsed = parse(text);
  return (
    <Field
      {...field}
      inputMode="decimal"
      autoComplete="off"
      value={text}
      error={touched && text && !parsed.ok ? parsed.error : null}
      onBlur={() => setTouched(true)}
      onChange={(event) => {
        const next = parse(event.target.value);
        setText(event.target.value);
        onChange(next.ok ? next.value : null);
      }}
    />
  );
}
