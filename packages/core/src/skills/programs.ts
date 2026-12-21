import { Effect } from "effect";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { contextTokens, licenseOk, parseSkill, rawSkillUrl } from "./parse.ts";
import { scan } from "./scan.ts";
import type { NewSkill, SkillBadge, SkillCatalogPort, SkillSourceKind } from "./types.ts";

/**
 * Skills (specs 148 e 149). Ler e buscar exigem `agents.run`; adicionar, ativar, apagar e pedir ao Batedor exigem `agents.manage` (a
 * rota confere). Licença incompatível ou achado de segurança bloqueia a ativação; a skill não verificada é marcada e quem gerencia
 * agentes decide (política do MVP).
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });
const remote = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({ try: work, catch: () => new InvalidInput({ field: "url" }) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TEXT = 50_000;

/** Converte o texto de um `SKILL.md` no formato do WWA+ com as verificações. */
export function convert(
  text: string,
  from: { kind: SkillSourceKind; url: string | null; badge: SkillBadge; query: string | null; fallbackName: string },
): NewSkill {
  const parsed = parseSkill(text.slice(0, MAX_TEXT), from.fallbackName);
  const findings = scan(parsed.body);
  const ok = licenseOk(parsed.license);
  const blocked = !ok || findings.length > 0;
  return {
    name: parsed.name,
    description: parsed.description,
    instructions: parsed.body === "" ? parsed.name : parsed.body,
    sourceKind: from.kind,
    sourceUrl: from.url,
    author: parsed.author,
    license: parsed.license,
    licenseOk: ok,
    badge: from.badge,
    tools: parsed.tools,
    permissions: parsed.permissions,
    contextTokens: contextTokens(parsed.body),
    findings,
    status: blocked ? "blocked" : from.kind === "scout" ? "candidate" : "ready",
    scoutQuery: from.query,
  };
}

const save = (store: TenancyStore, ctx: TenantContext, skill: NewSkill) =>
  inTenant(store, ctx, async (tx) => {
    const saved = await tx.insertSkill(skill);
    await tx.appendAudit({
      action: "skill.added",
      targetType: "skill",
      targetId: saved.id,
      data: { source: skill.sourceKind, url: skill.sourceUrl, status: skill.status, license: skill.license },
    });
    return saved;
  });

/** Colar um link (GitHub, registro de skills, gist): o WWA+ importa e traduz. */
export const importSkillLink = (store: TenancyStore, ctx: TenantContext, catalog: SkillCatalogPort, url: string) =>
  Effect.gen(function* () {
    let raw: string;
    try {
      raw = rawSkillUrl(url.trim());
    } catch {
      return yield* Effect.fail(new InvalidInput({ field: "url" }));
    }
    if (!/^https?:\/\//.test(raw)) return yield* Effect.fail(new InvalidInput({ field: "url" }));
    // O mesmo link já adicionado devolve a skill que existe (sem duplicar).
    const existing = (yield* inTenant(store, ctx, (tx) => tx.listSkills())).find((s) => s.sourceUrl === url.trim());
    if (existing !== undefined) return existing;
    const text = yield* remote(() => catalog.fetchSkill(raw));
    if (text.trim() === "") return yield* Effect.fail(new InvalidInput({ field: "url" }));
    return yield* save(
      store,
      ctx,
      convert(text, { kind: "link", url: url.trim(), badge: "community", query: null, fallbackName: "Skill" }),
    );
  });

/** Enviar um arquivo `SKILL.md` (ou um procedimento em markdown) da empresa. */
export const importSkillFile = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { fileName: string; content: string },
) =>
  Effect.gen(function* () {
    if (input.content.trim() === "" || input.content.length > MAX_TEXT)
      return yield* Effect.fail(new InvalidInput({ field: "content" }));
    const fallbackName = input.fileName.replace(/\.(md|markdown|txt)$/i, "").slice(0, 120) || "Skill";
    return yield* save(
      store,
      ctx,
      convert(input.content, { kind: "file", url: null, badge: "company", query: null, fallbackName }),
    );
  });

export const listSkills = (store: TenancyStore, ctx: TenantContext) => inTenant(store, ctx, (tx) => tx.listSkills());

/** Ativar ou desativar uma skill num agente (candidata do Batedor vira pronta ao ser adicionada). */
export const setAgentSkill = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { agentId: string; skillId: string; enabled: boolean },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId) || !UUID.test(input.skillId)) return yield* Effect.fail(new NotFound());
    const r = yield* inTenant(store, ctx, async (tx) => {
      const skill = (await tx.listSkills()).find((s) => s.id === input.skillId);
      if (skill === undefined || !(await tx.listAgents()).some((a) => a.id === input.agentId))
        return "not_found" as const;
      if (skill.status === "blocked") return "blocked" as const;
      if (skill.status === "candidate" && input.enabled) await tx.setSkillStatus(skill.id, "ready");
      await tx.setAgentSkill(input.agentId, input.skillId, input.enabled);
      await tx.appendAudit({
        action: input.enabled ? "skill.enabled" : "skill.disabled",
        targetType: "skill",
        targetId: input.skillId,
        data: { agentId: input.agentId, badge: skill.badge },
      });
      return "ok" as const;
    });
    if (r === "not_found") return yield* Effect.fail(new NotFound());
    if (r === "blocked") return yield* Effect.fail(new InvalidInput({ field: "skill" }));
  });

export const removeSkill = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const ok = yield* inTenant(store, ctx, async (tx) => {
      if (!(await tx.deleteSkill(id))) return false;
      await tx.appendAudit({ action: "skill.removed", targetType: "skill", targetId: id, data: {} });
      return true;
    });
    if (!ok) return yield* Effect.fail(new NotFound());
  });

/**
 * Batedor sob demanda (spec 149): busca nos registros do mercado, baixa cada candidato, confere licença e segurança, converte e guarda
 * como candidato não verificado (ou bloqueado), para a pessoa decidir. Nada vai para a Galeria pública por aqui.
 */
export const askScout = (store: TenancyStore, ctx: TenantContext, catalog: SkillCatalogPort, query: string) =>
  Effect.gen(function* () {
    const q = query.trim();
    if (q.length < 3 || q.length > 300) return yield* Effect.fail(new InvalidInput({ field: "query" }));
    const entries = yield* Effect.tryPromise({
      try: () => catalog.searchMarket(q),
      catch: (cause) => new Unavailable({ cause }),
    });
    const known = new Set(
      (yield* inTenant(store, ctx, (tx) => tx.listSkills())).map((s) => s.sourceUrl).filter((u) => u !== null),
    );
    const found = [];
    for (const entry of entries.slice(0, 5)) {
      if (known.has(entry.url)) continue;
      const text = yield* Effect.tryPromise({ try: () => catalog.fetchSkill(entry.url), catch: () => null }).pipe(
        Effect.catch(() => Effect.succeed(null)),
      );
      if (text === null || text.trim() === "") continue;
      const skill = convert(text, {
        kind: "scout",
        url: entry.url,
        badge: "scout",
        query: q,
        fallbackName: entry.name,
      });
      found.push(
        yield* save(store, ctx, {
          ...skill,
          license: skill.license ?? entry.license,
          author: skill.author ?? entry.source,
        }),
      );
    }
    return found;
  });

/**
 * Uma busca só (spec 148): skills da empresa, agentes, itens da Galeria (verificados) e candidatos do mercado, separados por origem;
 * verificado nunca fica abaixo de não verificado que resolve o mesmo.
 */
export const searchAll = (store: TenancyStore, ctx: TenantContext, query: string) =>
  inTenant(store, ctx, async (tx) => {
    const words = query
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    const score = (text: string) => words.filter((w) => text.toLowerCase().includes(w)).length;
    const [skills, agents, gallery] = await Promise.all([tx.listSkills(), tx.listAgents(), tx.listGalleryItems()]);
    const rank: Record<SkillBadge, number> = { verified: 3, company: 2, community: 1, scout: 0 };
    const company = [
      ...skills
        .filter((s) => s.status !== "candidate")
        .map((s) => ({
          kind: "skill" as const,
          id: s.id,
          title: s.name,
          detail: s.description,
          badge: s.badge,
          score: score(`${s.name} ${s.description}`),
        })),
      ...agents.map((a) => ({
        kind: "agent" as const,
        id: a.id,
        title: a.name,
        detail: a.area,
        badge: "company" as const,
        score: score(a.name),
      })),
    ];
    const galleryHits = gallery.map((g) => ({
      kind: "gallery" as const,
      id: g.id,
      title: g.title["pt-BR"] ?? g.slug,
      detail: g.summary["pt-BR"] ?? "",
      badge: "verified" as const,
      score: score(`${Object.values(g.title).join(" ")} ${Object.values(g.summary).join(" ")}`),
    }));
    const market = skills
      .filter((s) => s.status === "candidate")
      .map((s) => ({
        kind: "skill" as const,
        id: s.id,
        title: s.name,
        detail: s.description,
        badge: s.badge,
        score: score(`${s.name} ${s.description}`),
      }));
    const order = <T extends { score: number; badge: SkillBadge }>(list: T[]) =>
      list
        .filter((x) => words.length === 0 || x.score > 0)
        .sort((a, b) => rank[b.badge] - rank[a.badge] || b.score - a.score);
    return { company: order(company), gallery: order(galleryHits), market: order(market) };
  });
