"use client";

import { useSyncExternalStore } from "react";
import { defaultBidTimezone, validateTimezone } from "@/lib/bid-timezone";

const eventName = "job-tracker-timezone-change";
const temporaryPreferences = new Map<string, string>();

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(eventName, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(eventName, callback);
  };
}

function serverTimezone() {
  return defaultBidTimezone;
}

export function useTimezonePreference(userId: string) {
  const key = `job-tracker-timezone:${userId}`;
  const timezone = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return (
          validateTimezone(
            temporaryPreferences.get(key) ?? window.localStorage.getItem(key),
          ) ?? defaultBidTimezone
        );
      } catch {
        return temporaryPreferences.get(key) ?? defaultBidTimezone;
      }
    },
    serverTimezone,
  );

  function setTimezone(value: string) {
    const zone = validateTimezone(value);
    if (!zone) return;
    try {
      window.localStorage.setItem(key, zone);
      temporaryPreferences.delete(key);
    } catch {
      temporaryPreferences.set(key, zone);
    }
    window.dispatchEvent(new Event(eventName));
  }

  return { timezone, setTimezone };
}
