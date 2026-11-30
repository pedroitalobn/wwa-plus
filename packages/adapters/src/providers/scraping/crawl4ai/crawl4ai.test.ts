import { ScraperError } from "@wwa/core";
import { describe, expect, it } from "vitest";
import { createCrawl4aiScraper } from "./index.ts";

function fakeWorker(status: number, body: unknown) {
  const requests: { url: string; auth: string | null; body: unknown }[] = [];
  const fetchFn = (async (input: URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      auth: new Headers(init?.headers).get("authorization"),
      body: JSON.parse(String(init?.body)),
    });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { requests, scraper: createCrawl4aiScraper({ url: "http://worker.test", token: "tok", fetch: fetchFn }) };
}

describe("createCrawl4aiScraper", () => {
  it("envia URL, proxy e token ao worker", async () => {
    const page = {
      url: "https://x.com",
      finalUrl: "https://x.com",
      status: 200,
      title: "X",
      markdown: "# X",
      truncated: false,
      links: { internal: [], external: [] },
      durationMs: 9,
    };
    const { requests, scraper } = fakeWorker(200, page);
    expect(
      await scraper.scrape({
        url: "https://x.com",
        proxy: { server: "http://p:1", username: "u", password: "s" },
        timeoutMs: 1000,
      }),
    ).toEqual(page);
    expect(requests[0]).toEqual({
      url: "http://worker.test/scrape",
      auth: "Bearer tok",
      body: { url: "https://x.com", timeoutMs: 1000, proxy: { server: "http://p:1", username: "u", password: "s" } },
    });
  });
  it.each([
    [422, "BLOCKED_URL"],
    [504, "TIMEOUT"],
    [502, "PROXY_FAILED"],
    [400, "SOCKS5_AUTH_UNSUPPORTED"],
  ])("traduz %i %s", async (status, code) => {
    const { scraper } = fakeWorker(status, { code });
    await expect(scraper.scrape({ url: "https://x.com", proxy: null, timeoutMs: 1000 })).rejects.toEqual(
      new ScraperError(code as never),
    );
  });
  it("token errado, código desconhecido ou worker fora viram UNAVAILABLE", async () => {
    await expect(fakeWorker(401, { code: "UNAUTHORIZED" }).scraper.testProxy({ server: "http://p:1" })).rejects.toEqual(
      new ScraperError("UNAVAILABLE"),
    );
    const down = createCrawl4aiScraper({ url: "http://127.0.0.1:9", token: "t" });
    await expect(down.scrape({ url: "https://x.com", proxy: null, timeoutMs: 1000 })).rejects.toEqual(
      new ScraperError("UNAVAILABLE"),
    );
  });
});
