import { oc } from "@orpc/contract";
import { z } from "zod";

/** Raspagem e perfis de proxy (spec 156, doc 41). */
export const proxyKind = z.enum(["http", "https", "socks5"]);

export const proxyProfile = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: proxyKind,
  host: z.string(),
  port: z.number().int(),
  hasCredentials: z.boolean(),
  isDefault: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
});

export const scrapeResult = z.object({
  url: z.string(),
  finalUrl: z.string(),
  status: z.number().int(),
  title: z.string(),
  markdown: z.string(),
  truncated: z.boolean(),
  links: z.object({ internal: z.array(z.string()), external: z.array(z.string()) }),
  durationMs: z.number().int().nonnegative(),
  proxyProfileId: z.uuid().nullable(),
});

export const proxyTestResult = z.object({
  status: z.number().int(),
  durationMs: z.number().int().nonnegative(),
  sample: z.string(),
});

export type ProxyKind = z.infer<typeof proxyKind>;
export type ProxyProfile = z.infer<typeof proxyProfile>;
export type ScrapeResult = z.infer<typeof scrapeResult>;
export type ProxyTestResult = z.infer<typeof proxyTestResult>;

export const webContract = {
  /** `proxyProfileId` ausente = perfil padrão do workspace; `null` = sem proxy. */
  scrape: oc
    .input(
      z.object({
        url: z.string().min(1).max(2048),
        proxyProfileId: z.string().nullable().optional(),
        timeoutMs: z.number().int().min(1000).max(60000).default(30000),
      }),
    )
    .output(scrapeResult),
};

export const proxiesContract = {
  list: oc.output(z.array(proxyProfile)),
  create: oc
    .input(
      z.object({
        name: z.string().trim().min(1).max(80),
        kind: proxyKind,
        host: z.string().min(1).max(255),
        port: z.number().int().min(1).max(65535),
        username: z.string().max(300).optional(),
        password: z.string().max(300).optional(),
        isDefault: z.boolean().default(false),
      }),
    )
    .output(proxyProfile),
  remove: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
  test: oc.input(z.object({ id: z.string() })).output(proxyTestResult),
};
