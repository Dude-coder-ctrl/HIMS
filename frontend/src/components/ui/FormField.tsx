import type { InputHTMLAttributes, ReactNode } from "react";

export function FormField({ label, error, children, ...inputProps }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; children?: ReactNode }) {
  const id = inputProps.id ?? inputProps.name;
  return <div className="form-field"><label htmlFor={id}>{label}</label>{children ?? <input {...inputProps} id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />}{error && <span className="field-error" id={`${id}-error`} role="alert">{error}</span>}</div>;
}
