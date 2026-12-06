"use client";

// A row of filters for the ops lists. Edits stay in a draft until "Show"; the applied values go to
// the API as the query string. The server rejects a bad filter with 422 and names it in `fields`,
// so each error shows under its own input.

import type { FormEvent, ReactNode } from "react";
import { Field, SelectField } from "@/frontend/components/ui/field";
import { Button } from "@/frontend/components/ui/button";
import type { ApiFailure } from "@/frontend/lib/api";

export type FilterDef =
  | { key: string; label: string; kind: "text"; placeholder?: string; hint?: string }
  | { key: string; label: string; kind: "date" }
  | { key: string; label: string; kind: "select"; options: { value: string; label: string }[] };

export type Filters = Record<string, string>;

export function FilterForm({
  defs,
  draft,
  onDraft,
  onApply,
  onClear,
  error,
  extra,
}: {
  defs: FilterDef[];
  draft: Filters;
  onDraft: (next: Filters) => void;
  onApply: () => void;
  onClear: () => void;
  error: ApiFailure | null;
  extra?: ReactNode;
}) {
  function submit(e: FormEvent) {
    e.preventDefault();
    onApply();
  }
  const set = (k: string, v: string) => onDraft({ ...draft, [k]: v });
  return (
    <form onSubmit={submit} className="mb-5 rounded-[18px] border border-line bg-surface p-4" aria-label="Filters">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {defs.map((d) =>
          d.kind === "select" ? (
            <SelectField key={d.key} label={d.label} value={draft[d.key] ?? ""} onChange={(e) => set(d.key, e.target.value)} options={[{ value: "", label: "Any" }, ...d.options]} error={error?.fields[d.key]} />
          ) : (
            <Field
              key={d.key}
              label={d.label}
              type={d.kind === "date" ? "date" : "text"}
              placeholder={d.kind === "text" ? d.placeholder : undefined}
              hint={d.kind === "text" ? d.hint : undefined}
              value={draft[d.key] ?? ""}
              onChange={(e) => set(d.key, e.target.value)}
              error={error?.fields[d.key]}
            />
          ),
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm">
          Show
        </Button>
        <Button variant="quiet" size="sm" onClick={onClear}>
          Clear filters
        </Button>
        {extra}
      </div>
    </form>
  );
}

/** Only the filters that have a value, trimmed, for the query string. */
export function activeFilters(f: Filters): Record<string, string> {
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v !== ""));
}
