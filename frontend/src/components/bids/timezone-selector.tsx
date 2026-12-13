"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/primitives";
import { getSupportedTimezones, validateTimezone } from "@/lib/bid-timezone";

export function TimezoneSelector({
  timezone,
  onChange,
}: {
  timezone: string;
  onChange: (zone: string) => void;
}) {
  const listId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [options, setOptions] = useState<
    ReturnType<typeof getSupportedTimezones>
  >([]);

  function select(value: string) {
    const zone =
      options.find(({ zone }) => zone.toLowerCase() === value.toLowerCase())
        ?.zone ?? validateTimezone(value);
    if (zone) onChange(zone);
    return zone;
  }

  return (
    <label className="filter-label timezone-filter">
      Timezone
      <Input
        list={listId}
        value={draft ?? timezone}
        autoComplete="off"
        onFocus={(event) => {
          if (!options.length) setOptions(getSupportedTimezones());
          event.currentTarget.select();
        }}
        onChange={(event) => {
          const value = event.target.value;
          setDraft(value);
          select(value);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setDraft(null);
          if (event.key === "Enter") {
            // The native combobox can first accept a suggestion and dispatch a change.
            if (select(event.currentTarget.value)) setDraft(null);
          }
        }}
      />
      <datalist id={listId}>
        {options.map(({ zone, label }) => (
          <option key={zone} value={zone} label={label} />
        ))}
      </datalist>
    </label>
  );
}
