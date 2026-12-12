"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Field, Input } from "@/components/ui/primitives";
import { api } from "@/lib/api/client";

export function RecordPicker<T extends { id: string }>({
  path,
  label,
  value,
  onChange,
  display,
  error,
  optional = false,
}: {
  path: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  display: (item: T) => string;
  error?: string;
  optional?: boolean;
}) {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const handle = window.setTimeout(() => setSearch(input.trim()), 220);
    return () => window.clearTimeout(handle);
  }, [input]);
  const list = useQuery({
    queryKey: ["options", path, search],
    queryFn: ({ signal }) =>
      api.page<T>(path, { search, page: 1, limit: 35 }, signal),
  });
  const listed = list.data?.data ?? [];
  const missing = Boolean(value) && !listed.some((row) => row.id === value);
  const selection = useQuery({
    queryKey: ["option", path, value],
    queryFn: ({ signal }) => api.data<T>(`${path}/${value}`, { signal }),
    enabled: Boolean(value) && missing,
  });
  const options =
    missing && selection.data ? [selection.data, ...listed] : listed;
  return (
    <div className="option-picker">
      <Field
        label={label}
        error={
          error || (list.isError ? "Options could not be loaded." : undefined)
        }
      >
        <select
          className="ui-select"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="" disabled={!optional}>
            {optional
              ? `Any ${label.toLowerCase()}`
              : list.isPending
                ? "Loading…"
                : "Select an option"}
          </option>
          {missing && !selection.data && (
            <option value={value}>Selected item</option>
          )}
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {display(item)}
            </option>
          ))}
        </select>
      </Field>
      <Input
        type="search"
        maxLength={100}
        aria-label={`Find ${label.toLowerCase()} options`}
        placeholder="Find options"
        value={input}
        onChange={(event) => setInput(event.target.value)}
      />
    </div>
  );
}
