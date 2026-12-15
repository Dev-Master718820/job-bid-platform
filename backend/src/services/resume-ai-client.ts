import OpenAI from "openai";
import { Agent } from "undici";

const connection = {
  dispatcher: new Agent({
    connect: { autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 1500 },
  }),
};

export function resumeAiClient(key: string, timeout: number) {
  return new OpenAI({
    apiKey: key,
    baseURL: "https://api.openai.com/v1",
    logLevel: "off",
    timeout,
    maxRetries: 0,
    fetch: (url, options) => fetch(url, { ...options, ...connection }),
  });
}
