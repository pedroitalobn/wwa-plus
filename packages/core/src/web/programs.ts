import { Effect } from "effect";
import { CreditsExhausted } from "../billing/errors.ts";
import { NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext } from "../tenancy/types.ts";
import { Conflict, InvalidProxy, InvalidUrl, ScrapeFailed } from "./errors.ts";
import {
  type ProxyKind,
  ProxyNameTaken,
  type ProxyProfileRecord,
  type ProxySpec,
  ScraperError,
  type SecretBox,
  type WebScraper,
} from "./types.ts";
import { isValidProxyHost, urlProblem } from "./url.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const unavailable = (cause: unknown) => new Unavailable({ cause });

/** Chama o motor; falhas conhecidas viram ScrapeFailed, o resto Unavailable. */
const callScraper = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) =>
      cause instanceof ScraperError && cause.code !== "UNAVAILABLE"
        ? new ScrapeFailed({ code: cause.code })
        : unavailable(cause),
  });

const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: Parameters<TenancyStore["inTenant"]>[1]) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work) as Promise<A>, catch: unavailable });

interface Credentials {
  readonly username?: string;
  readonly password?: string;
}

const serverOf = (p: Pick<ProxyProfileRecord, "kind" | "host" | "port">) => `${p.kind}://${p.host}:${p.port}`;

/** Monta o proxy da raspagem, abrindo as credenciais só em memória. */
const toSpec = (box: SecretBox, profile: ProxyProfileRecord, sealed: string | null) =>
  Effect.gen(function* () {
    if (sealed === null) return { server: serverOf(profile) } satisfies ProxySpec;
    const raw = yield* Effect.tryPromise({ try: () => box.open(sealed), catch: unavailable });
    const creds = JSON.parse(raw) as Credentials;
    return {
      server: serverOf(profile),
      ...(creds.username ? { username: creds.username } : {}),
      ...(creds.password ? { password: creds.password } : {}),
    } satisfies ProxySpec;
  });

/**
 * Perfil a usar: `undefined` = padrão do workspace (se houver), `null` = sem proxy, id = aquele perfil (NotFound se não for do tenant).
 */
const resolveProfile = (store: TenancyStore, ctx: TenantContext, proxyProfileId: string | null | undefined) =>
  Effect.gen(function* () {
    if (proxyProfileId === null) return null;
    if (proxyProfileId !== undefined && !UUID.test(proxyProfileId)) return yield* Effect.fail(new NotFound());
    const found = yield* inTenant<{ profile: ProxyProfileRecord; credentialsSealed: string | null } | null>(
      store,
      ctx,
      (tx) => (proxyProfileId === undefined ? tx.getDefaultProxyProfile() : tx.getProxyProfile(proxyProfileId)),
    );
    if (found === null && proxyProfileId !== undefined) return yield* Effect.fail(new NotFound());
    return found;
  });

export interface ScrapeInput {
  readonly url: string;
  readonly proxyProfileId?: string | null | undefined;
  readonly timeoutMs: number;
}

/** Raspa uma página pelo perfil de proxy escolhido e audita (spec 156, US1 e US2). */
export const scrapePage = (
  deps: { store: TenancyStore; scraper: WebScraper; box: SecretBox },
  ctx: TenantContext,
  input: ScrapeInput,
) =>
  Effect.gen(function* () {
    const problem = urlProblem(input.url);
    if (problem !== null) return yield* Effect.fail(new InvalidUrl({ reason: problem }));
    const found = yield* resolveProfile(deps.store, ctx, input.proxyProfileId);
    const proxy = found === null ? null : yield* toSpec(deps.box, found.profile, found.credentialsSealed);
    // Créditos de plataforma (spec 005): debita antes de raspar; sem saldo, nada roda. Se a raspagem falhar, devolve.
    const reference = `web.scrape:${globalThis.crypto.randomUUID()}`;
    const charged = yield* inTenant<"ok" | "exhausted">(deps.store, ctx, (tx) =>
      tx.chargeCredits({ resource: "web.scrape", units: 1, reference }),
    );
    if (charged === "exhausted") return yield* Effect.fail(new CreditsExhausted({ resource: "web.scrape" }));
    const outcome = yield* callScraper(() =>
      deps.scraper.scrape({ url: input.url, proxy, timeoutMs: input.timeoutMs }),
    ).pipe(
      Effect.tapError(() => inTenant(deps.store, ctx, (tx) => tx.refundCredits({ resource: "web.scrape", reference }))),
    );
    const proxyProfileId = found?.profile.id ?? null;
    yield* inTenant(deps.store, ctx, (tx) =>
      tx.appendAudit({
        action: "web.scraped",
        targetType: "web_scrape",
        targetId: globalThis.crypto.randomUUID(),
        data: { host: new URL(input.url).hostname, status: outcome.status, proxyProfileId },
      }),
    );
    return { ...outcome, proxyProfileId };
  });

export const listProxyProfiles = (store: TenancyStore, ctx: TenantContext) =>
  inTenant<ProxyProfileRecord[]>(store, ctx, (tx) => tx.listProxyProfiles());

export interface ProxyProfileInput {
  readonly name: string;
  readonly kind: ProxyKind;
  readonly host: string;
  readonly port: number;
  readonly username?: string | undefined;
  readonly password?: string | undefined;
  readonly isDefault: boolean;
}

/** Cria um perfil com as credenciais cifradas pela SecretBox (FR-006) e audita. */
export const createProxyProfile = (
  deps: { store: TenancyStore; box: SecretBox },
  ctx: TenantContext,
  input: ProxyProfileInput,
) =>
  Effect.gen(function* () {
    const name = input.name.trim();
    if (name.length === 0 || name.length > 80) return yield* Effect.fail(new InvalidProxy({ reason: "name" }));
    if (!isValidProxyHost(input.host)) return yield* Effect.fail(new InvalidProxy({ reason: "host" }));
    if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
      return yield* Effect.fail(new InvalidProxy({ reason: "port" }));
    }
    const hasCredentials = Boolean(input.username || input.password);
    if (input.kind === "socks5" && hasCredentials)
      return yield* Effect.fail(new InvalidProxy({ reason: "socks5Auth" }));
    const credentialsSealed = hasCredentials
      ? yield* Effect.tryPromise({
          try: () => deps.box.seal(JSON.stringify({ username: input.username ?? "", password: input.password ?? "" })),
          catch: unavailable,
        })
      : null;
    return yield* Effect.tryPromise({
      try: () =>
        deps.store.inTenant(ctx, async (tx) => {
          const profile = await tx.insertProxyProfile({
            name,
            kind: input.kind,
            host: input.host,
            port: input.port,
            credentialsSealed,
            isDefault: input.isDefault,
          });
          await tx.appendAudit({
            action: "proxy_profile.created",
            targetType: "proxy_profile",
            targetId: profile.id,
            data: { kind: profile.kind, host: profile.host, isDefault: profile.isDefault },
          });
          return profile;
        }),
      catch: (cause): Conflict | Unavailable => (cause instanceof ProxyNameTaken ? new Conflict() : unavailable(cause)),
    });
  });

export const removeProxyProfile = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const removed = yield* inTenant<boolean>(store, ctx, async (tx) => {
      if (!(await tx.deleteProxyProfile(id))) return false;
      await tx.appendAudit({ action: "proxy_profile.deleted", targetType: "proxy_profile", targetId: id });
      return true;
    });
    if (!removed) return yield* Effect.fail(new NotFound());
    return { id };
  });

/** Testa um perfil abrindo a URL de verificação do worker pelo proxy. */
export const testProxyProfile = (
  deps: { store: TenancyStore; scraper: WebScraper; box: SecretBox },
  ctx: TenantContext,
  id: string,
) =>
  Effect.gen(function* () {
    const found = yield* resolveProfile(deps.store, ctx, id);
    if (found === null) return yield* Effect.fail(new NotFound());
    const proxy = yield* toSpec(deps.box, found.profile, found.credentialsSealed);
    return yield* callScraper(() => deps.scraper.testProxy(proxy));
  });
