"use client";

import { useId } from "react";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  after?: React.ReactNode;
};

export function Field({ label, hint, error, after, className = "", ...input }: Props) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-bold">
        {label}
      </label>
      <div className="flex items-center gap-3">
        <input
          id={id}
          className="field"
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          {...input}
        />
        {after}
      </div>
      {(error || hint) && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? "font-bold" : ""}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

type SelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "id"> & { label: string; hint?: React.ReactNode };

export function SelectField({ label, hint, children, className = "", ...select }: SelectProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-bold">
        {label}
      </label>
      <select id={id} className="field" aria-describedby={hint ? `${id}-note` : undefined} {...select}>
        {children}
      </select>
      {hint && (
        <p id={`${id}-note`} className="mt-1.5 text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Big choices in place of small radio dots, for gloves and dusty screens. */
export function Choices<T extends string | number>({
  legend,
  value,
  onChange,
  options,
  columns = false,
}: {
  legend: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; note?: string }[];
  columns?: boolean;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 font-bold">{legend}</legend>
      <div className={columns ? "grid auto-cols-fr grid-flow-col gap-2" : "grid gap-2"}>
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-14 cursor-pointer items-center gap-3 rounded border-2 border-slab bg-white px-3 py-2 has-checked:border-ink has-checked:shadow-[inset_6px_0_0_var(--color-tape)] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-chalk"
          >
            <input
              type="radio"
              name={name}
              className={columns ? "sr-only" : "size-5 accent-ink"}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span className={columns ? "w-full text-center" : ""}>
              <span className="block font-bold">{option.label}</span>
              {option.note && <span className="block text-sm">{option.note}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
