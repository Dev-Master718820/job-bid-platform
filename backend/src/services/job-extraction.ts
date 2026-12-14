import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { load } from "cheerio";
import ipaddr from "ipaddr.js";
import {
  jobExtractionResultSchema,
  jobSourceUrl,
  resumeJobDescriptionLimit,
} from "@job-bid/shared";
import type { ExtractedJob } from "@job-bid/shared";
import { HttpError } from "../utils/http.js";

const MAX_BYTES = 1024 * 1024;
const timeout = 8000;
const failureMessage =
  "Unable to retrieve job information from this URL. Please enter the company name and job description manually.";

export function isPublicJobAddress(address: string): boolean {
  if (!ipaddr.isValid(address) || address.includes("%")) return false;
  const ip = ipaddr.parse(address);
  if (ip.kind() === "ipv4") {
    const ipv4 = ip as ipaddr.IPv4;
    return (
      ipv4.range() === "unicast" &&
      !ipv4.match(ipaddr.IPv4.parse("198.18.0.0"), 15)
    );
  }
  const ipv6 = ip as ipaddr.IPv6;
  return (
    ipv6.range() === "unicast" && ipv6.match(ipaddr.IPv6.parse("2000::"), 3)
  );
}

function acceptedUrl(value: string) {
  const url = new URL(jobSourceUrl.parse(value));
  if (url.port && url.port !== (url.protocol === "https:" ? "443" : "80"))
    throw Error("Unexpected job URL port");
  return url;
}

async function readPage(
  url: URL,
  signal: AbortSignal,
): Promise<{ html: string } | { redirect: string }> {
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const literal = isIP(hostname);
  const addresses = literal
    ? [{ address: hostname, family: literal }]
    : await lookup(hostname, { all: true, verbatim: true });
  signal.throwIfAborted();
  if (
    !addresses.length ||
    addresses.some((item) => !isPublicJobAddress(item.address))
  )
    throw Error("Non-public job URL");
  // Pin the validated address without changing the HTTP Host or TLS server name.
  const resolved = addresses.find((item) => item.family === 4) ?? addresses[0];
  const transport = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const request = transport.get(
      url,
      {
        agent: false,
        signal,
        family: resolved.family,
        lookup: (_hostname, options, callback) =>
          options.all
            ? callback(null, [resolved])
            : callback(null, resolved.address, resolved.family),
        headers: {
          Accept: "text/html, application/xhtml+xml",
          "Accept-Encoding": "identity",
          "User-Agent": "JobBid/1.0 JobPosting extractor",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const location = response.headers.location;
        if ([301, 302, 303, 307, 308].includes(status) && location) {
          response.destroy();
          resolve({ redirect: location });
          return;
        }
        if (
          status !== 200 ||
          !/^\s*(text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(
            response.headers["content-type"] ?? "",
          ) ||
          (response.headers["content-encoding"] ?? "identity").toLowerCase() !==
            "identity" ||
          Number(response.headers["content-length"]) > MAX_BYTES
        ) {
          response.destroy();
          reject(Error("Unsupported job page response"));
          return;
        }
        const chunks: Buffer[] = [];
        let length = 0;
        response.on("data", (chunk: Buffer) => {
          length += chunk.length;
          if (length > MAX_BYTES) {
            request.destroy(Error("Maximum job page size exceeded"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () =>
          resolve({ html: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    request.on("error", reject);
  });
}

const collectJobPostings = (
  value: unknown,
  depth = 0,
): Record<string, unknown>[] => {
  if (!value || typeof value !== "object" || depth > 12) return [];
  if (Array.isArray(value))
    return value.flatMap((item) => collectJobPostings(item, depth + 1));
  const entry = value as Record<string, unknown>;
  const types = Array.isArray(entry["@type"])
    ? entry["@type"]
    : [entry["@type"]];
  if (
    types.some(
      (type) => typeof type === "string" && /(^|[:/])JobPosting$/.test(type),
    )
  )
    return [entry];
  return [entry["@graph"], entry.mainEntity].flatMap((child) =>
    collectJobPostings(child, depth + 1),
  );
};

function plainText(value: unknown, limit = 255): string | null {
  if (typeof value !== "string") return null;
  const $ = load(value, {}, false);
  $("script, style, iframe, noscript").remove();
  $("br").replaceWith("\n");
  $("p, div, li, h1, h2, h3, h4, section").each((_, node) => {
    $(node).append("\n");
  });
  return (
    $.root()
      .text()
      .replace(/\r/g, "")
      .replace(/[^\S\n]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, limit) || null
  );
}
function jobDescription(value: unknown) {
  const text = plainText(value, Infinity);
  if (text && text.length > resumeJobDescriptionLimit)
    throw new HttpError(
      422,
      "JOB_DESCRIPTION_TOO_LONG",
      "The job posting exceeds the supported description length. Paste the relevant sections manually.",
    );
  return text;
}
function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function extractJobPosting(
  html: string,
  source?: URL,
): ExtractedJob | null {
  const $ = load(html);
  const matches = $('script[type="application/ld+json"]')
    .toArray()
    .flatMap((node) => {
      try {
        return collectJobPostings(JSON.parse($(node).text()));
      } catch {
        return [];
      }
    })
    .filter((item) => plainText(item.description, Infinity));
  const primary = matches[0];
  if (primary) {
    // Avoid selecting an arbitrary vacancy when the page lists several.
    if (
      matches.some(
        (candidate) =>
          candidate.title !== primary.title ||
          candidate.description !== primary.description,
      )
    )
      return null;
    const organization = asObject(primary.hiringOrganization);
    const locations = Array.isArray(primary.jobLocation)
      ? primary.jobLocation
      : [primary.jobLocation];
    const location = locations
      .slice(0, 4)
      .map((location) => {
        const address = asObject(location).address;
        if (typeof address === "string") return plainText(address);
        const fields = asObject(address);
        return [
          fields.addressLocality,
          fields.addressRegion,
          fields.addressCountry,
        ]
          .map((value) =>
            plainText(typeof value === "object" ? asObject(value).name : value),
          )
          .filter(Boolean)
          .join(", ");
      })
      .filter(Boolean)
      .join(" · ");
    return jobExtractionResultSchema.parse({
      role: plainText(primary.title),
      company: plainText(organization.name ?? primary.hiringOrganization),
      job_description: jobDescription(primary.description),
      location: plainText(location || primary.jobLocationType),
      employment_type: plainText(
        Array.isArray(primary.employmentType)
          ? primary.employmentType
              .filter((v) => typeof v === "string")
              .join(", ")
          : primary.employmentType,
      ),
    });
  }
  const posting = $('[itemtype$="/JobPosting"]');
  if (
    !posting.length &&
    source &&
    ["job-boards.greenhouse.io", "boards.greenhouse.io"].includes(
      source.hostname,
    ) &&
    /^\/[^/]+\/jobs\/\d+\/?$/.test(source.pathname)
  ) {
    const board = $("main.job-post");
    const details = board.find(".job__description");
    const role = plainText(board.find(".job__title h1").text());
    const description =
      details.length === 1 ? jobDescription(details.html()) : null;
    if (!role || !description) return null;
    const title = $("title").text().trim();
    const prefix = "Job Application for " + role + " at ";
    return jobExtractionResultSchema.parse({
      role,
      company: title.startsWith(prefix)
        ? plainText(title.slice(prefix.length))
        : null,
      job_description: description,
      location: plainText(board.find(".job__location").text()),
      employment_type: null,
    });
  }
  if (posting.length !== 1) return null;
  const description = posting.find('[itemprop="description"]').first();
  if (!description.length) return null;
  const prop = (property: string) => {
    const field = posting.find(`[itemprop="${property}"]`).first();
    return plainText(field.attr("content") ?? field.text());
  };
  const text = jobDescription(
    description.attr("content") ?? description.html(),
  );
  return text
    ? jobExtractionResultSchema.parse({
        role: prop("title"),
        company: prop("hiringOrganization"),
        job_description: text,
        location: prop("jobLocation"),
        employment_type: prop("employmentType"),
      })
    : null;
}

export async function getJobInformation(value: string): Promise<ExtractedJob> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function retrieve() {
    let url = acceptedUrl(value);
    for (let hop = 0; hop < 4; hop++) {
      const result = await readPage(url, controller.signal);
      if ("redirect" in result) {
        url = acceptedUrl(new URL(result.redirect, url).href);
        continue;
      }
      const posting = extractJobPosting(result.html, url);
      if (posting) return posting;
      break;
    }
    throw Error("Job posting metadata unavailable");
  }
  try {
    return await Promise.race([
      retrieve(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(Error("Job extraction timed out"));
        }, timeout);
      }),
    ]);
  } catch (error) {
    if (error instanceof HttpError && error.code === "JOB_DESCRIPTION_TOO_LONG")
      throw error;
    throw new HttpError(422, "JOB_EXTRACTION_FAILED", failureMessage);
  } finally {
    clearTimeout(timer);
  }
}
