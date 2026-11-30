import { type ProxySpec, type ScrapeErrorCode, type ScrapeOutcome, ScraperError, type WebScraper } from "@wwa/core";

const KNOWN: readonly ScrapeErrorCode[] = [
  "BLOCKED_URL",
  "TIMEOUT",
  "PROXY_FAILED",
  "FETCH_FAILED",
  "SOCKS5_AUTH_UNSUPPORTED",
];

export interface Crawl4aiOptions {
  /** Endereço do worker `apps/scraper` (ex.: http://127.0.0.1:4320). */
  readonly url: string;
  /** Token interno do worker (WWA_SCRAPER_TOKEN). */
  readonly token: string;
  readonly fetch?: typeof fetch;
}

/** WebScraper sobre o worker de raspagem (Crawl4AI). Credenciais do proxy só viajam no corpo do pedido interno. */
export function createCrawl4aiScraper(options: Crawl4aiOptions): WebScraper {
  const doFetch = options.fetch ?? fetch;

  async function call<A>(path: string, body: unknown, timeoutMs: number): Promise<A> {
    let response: Response;
    try {
      response = await doFetch(new URL(path, options.url), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${options.token}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs + 10_000),
      });
    } catch {
      throw new ScraperError("UNAVAILABLE");
    }
    if (response.ok) return (await response.json()) as A;
    const code = ((await response.json().catch(() => ({}))) as { code?: string }).code;
    throw new ScraperError(KNOWN.includes(code as ScrapeErrorCode) ? (code as ScrapeErrorCode) : "UNAVAILABLE");
  }

  const proxyBody = (proxy: ProxySpec) => ({
    server: proxy.server,
    ...(proxy.username ? { username: proxy.username } : {}),
    ...(proxy.password ? { password: proxy.password } : {}),
  });

  return {
    scrape: ({ url, proxy, timeoutMs }) =>
      call<ScrapeOutcome>("/scrape", { url, timeoutMs, ...(proxy ? { proxy: proxyBody(proxy) } : {}) }, timeoutMs),
    testProxy: (proxy) => call("/proxy-test", { proxy: proxyBody(proxy) }, 20_000),
  };
}
