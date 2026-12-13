import { Temporal } from "@js-temporal/polyfill";

export const defaultBidTimezone = "UTC";

const commonZones: Record<string, string> = {
  UTC: "Coordinated Universal Time",
  "America/New_York": "New York — Eastern Time, United States",
  "America/Chicago": "Chicago — Central Time, United States",
  "America/Denver": "Denver — Mountain Time, United States",
  "America/Los_Angeles": "Los Angeles — Pacific Time, United States",
  "Europe/London": "London, United Kingdom",
  "Europe/Berlin": "Berlin, Germany",
  "Europe/Paris": "Paris, France",
  "Asia/Dubai": "Dubai, United Arab Emirates",
  "Asia/Kolkata": "Kolkata, India",
  "Asia/Singapore": "Singapore",
  "Asia/Tokyo": "Tokyo, Japan",
  "Asia/Seoul": "Seoul, South Korea",
  "Australia/Sydney": "Sydney, Australia",
  "Pacific/Auckland": "Auckland, New Zealand",
};

export function validateTimezone(value: string | null): string | null {
  if (value === defaultBidTimezone) return value;
  if (!value || !/^[a-z_+-]+(?:\/[a-z0-9_+-]+)+$/i.test(value)) return null;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return null;
  }
}

export function getSupportedTimezones() {
  const available = Intl.supportedValuesOf?.("timeZone") ?? [];
  return [...new Set([...Object.keys(commonZones), ...available])]
    .filter((zone) => validateTimezone(zone) !== null)
    .map((zone) => ({
      zone,
      label: commonZones[zone] ?? zone.replaceAll("_", " "),
    }));
}

const formatters = new Map<string, Intl.DateTimeFormat>();

export function formatBidDatetime(
  datetime: string,
  timezone = defaultBidTimezone,
) {
  const date = new Date(datetime);
  if (Number.isNaN(date.getTime())) return "—";

  const zone = formatters.has(timezone)
    ? timezone
    : (validateTimezone(timezone) ?? defaultBidTimezone);
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
      timeZoneName: "short",
    });
    formatters.set(zone, formatter);
  }
  return formatter.format(date);
}

export function bidDateBounds(from: string, through: string, timezone: string) {
  const zone = validateTimezone(timezone) ?? defaultBidTimezone;

  function boundary(day: string, nextDay: boolean) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
    const date = Temporal.PlainDate.from(day);
    return (nextDay ? date.add({ days: 1 }) : date)
      .toZonedDateTime(zone)
      .toInstant()
      .toString({ smallestUnit: "millisecond" });
  }

  return { from: boundary(from, false), to: boundary(through, true) };
}
