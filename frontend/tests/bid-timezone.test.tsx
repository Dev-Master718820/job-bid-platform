import { describe, expect, it } from "vitest";
import { bidCreateSchema, bidPatchSchema } from "@job-bid/shared";
import {
  bidDateBounds,
  formatBidDatetime,
  getSupportedTimezones,
  validateTimezone,
} from "../src/lib/bid-timezone";

describe("bid display zones", () => {
  const timestamp = "2026-12-13T13:30:00.000Z";
  it.each([
    ["UTC", /Dec 13, 2026.*01:30:00 PM.*UTC/],
    ["America/New_York", /Dec 13, 2026.*08:30:00 AM.*EST/],
    ["Asia/Tokyo", /Dec 13, 2026.*10:30:00 PM/],
    ["Australia/Sydney", /Dec 14, 2026.*12:30:00 AM/],
    ["Asia/Kolkata", /Dec 13, 2026.*07:00:00 PM/],
  ])("formats %s from the same instant", (zone, expected) => {
    expect(formatBidDatetime(timestamp, zone)).toMatch(expected);
  });

  it("falls back to UTC for invalid zones, rejects fixed offsets and safely handles invalid instants", () => {
    expect(validateTimezone("+05:00")).toBeNull();
    expect(validateTimezone("EST")).toBeNull();
    expect(formatBidDatetime(timestamp, "This/Does_Not_Exist")).toBe(
      formatBidDatetime(timestamp),
    );
    expect(formatBidDatetime("invalid")).toBe("—");
    expect(getSupportedTimezones()).toContainEqual(
      expect.objectContaining({ zone: "UTC" }),
    );
  });

  it("uses half-open UTC boundaries for short and long DST days", () => {
    expect(
      bidDateBounds("2026-03-08", "2026-03-08", "America/New_York"),
    ).toEqual({
      from: "2026-03-08T05:00:00.000Z",
      to: "2026-03-09T04:00:00.000Z",
    });
    expect(
      bidDateBounds("2026-11-01", "2026-11-01", "America/New_York"),
    ).toEqual({
      from: "2026-11-01T04:00:00.000Z",
      to: "2026-11-02T05:00:00.000Z",
    });
    expect(
      formatBidDatetime("2026-07-13T13:30:00Z", "America/New_York"),
    ).toMatch(/09:30:00 AM.*EDT/);
  });

  it("keeps the query unchanged across timezones when there are no date filters", () => {
    expect(bidDateBounds("", "", "UTC")).toEqual(
      bidDateBounds("", "", "Asia/Tokyo"),
    );
  });
});

describe("bid payloads", () => {
  const manual = {
    profile_id: "71000000-0000-4000-8000-000000000011",
    company: "Example",
    role: "Engineer",
    resume_content: {},
  };
  it.each([undefined, null, "", " \t\n "])(
    "accepts missing URL input %s",
    (job_url) => {
      expect(
        bidCreateSchema.parse({ ...manual, job_url }).job_url ?? null,
      ).toBeNull();
    },
  );
  it("validates HTTP(S) URLs and keeps clearing separate from omission", () => {
    expect(
      bidCreateSchema.parse({ ...manual, job_url: " https://example.com " })
        .job_url,
    ).toBe("https://example.com");
    expect(
      bidCreateSchema.safeParse({ ...manual, job_url: "javascript:alert(1)" })
        .success,
    ).toBe(false);
    expect(bidPatchSchema.parse({ job_url: "" })).toEqual({ job_url: null });
    expect(bidPatchSchema.parse({ company: "Edited" })).toEqual({
      company: "Edited",
    });
  });
  it.each(["datetime", "user_id", "job_id"])(
    "rejects a client-supplied %s on create and edit",
    (field) => {
      expect(
        bidCreateSchema.safeParse({ ...manual, [field]: "attempt" }).success,
      ).toBe(false);
      expect(
        bidPatchSchema.safeParse({ company: "Edited", [field]: "attempt" })
          .success,
      ).toBe(false);
    },
  );
  it.each([[], null, 4, "text"])(
    "requires a resume object",
    (resume_content) => {
      expect(
        bidCreateSchema.safeParse({ ...manual, resume_content }).success,
      ).toBe(false);
    },
  );
});
