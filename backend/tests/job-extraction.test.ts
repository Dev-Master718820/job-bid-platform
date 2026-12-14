import { describe, expect, it } from "vitest";
import {
  extractJobPosting,
  getJobInformation,
  isPublicJobAddress,
} from "../src/services/job-extraction.js";

function markup(value: unknown) {
  return (
    '<script type="application/ld+json">' + JSON.stringify(value) + "</script>"
  );
}
const posting = {
  "@type": "JobPosting",
  title: "Infrastructure Engineer",
  description:
    "<p>Build reliable services.</p><p>Work across regions &amp; teams.</p>",
  hiringOrganization: { name: "Public Company" },
  jobLocation: {
    address: {
      addressLocality: "Denver",
      addressRegion: "CO",
      addressCountry: "US",
    },
  },
  employmentType: ["FULL_TIME", "CONTRACT"],
};
describe("public job extraction", () => {
  it("reads a real JobPosting graph as plain text and extracts identified employer details", () => {
    expect(
      extractJobPosting(
        markup({ "@graph": [{ "@type": "WebPage" }, posting] }),
      ),
    ).toEqual({
      role: "Infrastructure Engineer",
      company: "Public Company",
      job_description: "Build reliable services.\nWork across regions & teams.",
      location: "Denver, CO, US",
      employment_type: "FULL_TIME, CONTRACT",
    });
  });
  it("accepts semantic JobPosting markup and leaves unavailable fields empty", () => {
    expect(
      extractJobPosting(
        '<main itemtype="https://schema.org/JobPosting"><h1 itemprop="title">Engineer</h1><div itemprop="description"><p>Design testing tools.</p></div></main>',
      ),
    ).toEqual({
      role: "Engineer",
      company: null,
      job_description: "Design testing tools.",
      location: null,
      employment_type: null,
    });
  });
  it("rejects general pages and ambiguous listings instead of inventing a vacancy", () => {
    expect(
      extractJobPosting("<h1>Company careers</h1><p>Many open positions</p>"),
    ).toBeNull();
    expect(
      extractJobPosting(
        markup([posting, { ...posting, title: "Different role" }]),
      ),
    ).toBeNull();
  });
  it("extracts an identified Greenhouse job without JobPosting metadata", () => {
    const html =
      '<title>Job Application for Engineer at Example Company</title><main class="job-post"><div class="job__title"><h1>Engineer</h1></div><div class="job__location">Denver</div><div class="job__description"><p>Build reliable software.</p></div><form>Apply now</form></main>';
    const source = new URL("https://job-boards.greenhouse.io/example/jobs/123");
    expect(extractJobPosting(html, source)).toEqual({
      role: "Engineer",
      company: "Example Company",
      job_description: "Build reliable software.",
      location: "Denver",
      employment_type: null,
    });
    expect(
      extractJobPosting(html, new URL("https://example.com/jobs/123")),
    ).toBeNull();
  });
  it("allows global addresses and rejects non-public transport destinations", async () => {
    expect(isPublicJobAddress("1.1.1.1")).toBe(true);
    expect(isPublicJobAddress("2606:4700:4700::1111")).toBe(true);
    for (const address of [
      "127.0.0.1",
      "172.17.0.2",
      "100.64.0.1",
      "169.254.169.254",
      "198.18.0.1",
      "::1",
      "::ffff:192.168.1.2",
      "fc00::1",
      "fe80::1",
    ])
      expect(isPublicJobAddress(address)).toBe(false);
    await expect(getJobInformation("http://127.0.0.1/")).rejects.toMatchObject({
      status: 422,
      code: "JOB_EXTRACTION_FAILED",
    });
  });
});
