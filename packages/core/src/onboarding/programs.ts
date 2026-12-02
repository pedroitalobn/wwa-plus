import { Effect } from "effect";
import { createAgent } from "../harness/programs.ts";
import { type AgentArea, isAgentArea } from "../harness/types.ts";
import { InvalidInput, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext } from "../tenancy/types.ts";
import { cnpjDigits, suggest, validCnpj } from "./suggest.ts";
import type { CompanyLookup, CompanyProfile } from "./types.ts";

/**
 * Onboarding (spec 105): lê a empresa pelo site e pelo CNPJ, sugere áreas e conexões, cria a organização com quem cadastrou como dono e
 * ativa as áreas escolhidas como agentes do workspace. Ler e criar exigem só estar identificado; ativar exige `agents.manage`.
 */
const normalizeSite = (value: string) => {
  const raw = value.trim();
  if (raw === "") return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
};

export const readCompany = (lookup: CompanyLookup, input: { website: string | null; cnpj: string | null }) =>
  Effect.gen(function* () {
    const website = input.website === null ? null : normalizeSite(input.website);
    if (input.website !== null && input.website.trim() !== "" && website === null)
      return yield* Effect.fail(new InvalidInput({ field: "website" }));
    const digits = input.cnpj === null || input.cnpj.trim() === "" ? null : cnpjDigits(input.cnpj);
    if (digits !== null && !validCnpj(digits)) return yield* Effect.fail(new InvalidInput({ field: "cnpj" }));
    if (website === null && digits === null) return yield* Effect.fail(new InvalidInput({ field: "website" }));
    // Fonte de fora fora do ar não impede o cadastro: o perfil fica com o que deu para ler.
    const [company, site] = yield* Effect.all([
      digits === null
        ? Effect.succeed(null)
        : Effect.tryPromise(() => lookup.cnpj(digits)).pipe(Effect.catch(() => Effect.succeed(null))),
      website === null
        ? Effect.succeed(null)
        : Effect.tryPromise(() => lookup.site(website)).pipe(Effect.catch(() => Effect.succeed(null))),
    ]);
    const host = website === null ? null : new URL(website).hostname.replace(/^www\./, "");
    const profile: CompanyProfile = {
      cnpj: digits,
      website,
      name:
        company?.tradeName || company?.legalName || site?.title?.split(/[|·–-]/)[0]?.trim() || host || "Minha empresa",
      company,
      site,
    };
    return { profile, suggestions: suggest(profile) };
  });

const slugOf = (name: string) =>
  `${
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30) || "empresa"
  }-${Math.random().toString(36).slice(2, 8)}`;

export const createOrganizationFromCompany = (
  store: TenancyStore,
  lookup: CompanyLookup,
  userId: string,
  input: { name: string | null; website: string | null; cnpj: string | null; country: string },
) =>
  Effect.gen(function* () {
    if (!/^[A-Z]{2}$/.test(input.country)) return yield* Effect.fail(new InvalidInput({ field: "country" }));
    const { profile, suggestions } = yield* readCompany(lookup, input);
    const name = (input.name?.trim() || profile.name).slice(0, 120);
    const created = yield* Effect.tryPromise({
      try: () =>
        store.createOrganization(userId, {
          name,
          slug: slugOf(name),
          country: input.country,
          website: profile.website,
          taxId: profile.cnpj,
          profile,
          suggestions,
        }),
      catch: (cause) => new Unavailable({ cause }),
    });
    return { ...created, name, profile, suggestions };
  });

/** O perfil e as sugestões guardados na organização do contexto. */
export const getOnboarding = (store: TenancyStore, ctx: TenantContext) =>
  Effect.tryPromise({
    try: () => store.inTenant(ctx, (tx) => tx.getOrganizationProfile()),
    catch: (cause) => new Unavailable({ cause }),
  });

const AREA_NAMES: Readonly<Record<AgentArea, string>> = {
  chefe: "Chefe",
  atendimento: "Atendimento",
  vendas: "Vendas",
  comercial: "Comercial",
  financas: "Finanças",
  inteligencia: "Inteligência",
  marketing: "Marketing",
  logistica: "Logística",
  rh: "RH · Pessoas",
  juridico: "Jurídico",
  ti: "TI · Tecnologia",
  compras: "Compras",
  administrativo: "Administrativo",
  sucesso: "Sucesso do cliente",
  producao: "Produção",
  contabil: "Contábil · Fiscal",
  projetos: "Projetos",
  qualidade: "Qualidade",
};

/** Ativa as áreas escolhidas: um agente por área no workspace, com a forma e a cor da área (spec 119). */
export const activateAreas = (store: TenancyStore, ctx: TenantContext, areas: readonly string[]) =>
  Effect.gen(function* () {
    const chosen = [...new Set(areas)];
    if (chosen.length < 1 || chosen.length > 18 || !chosen.every(isAgentArea))
      return yield* Effect.fail(new InvalidInput({ field: "areas" }));
    const existing = new Set(
      (yield* Effect.tryPromise({
        try: () => store.inTenant(ctx, (tx) => tx.listAgents()),
        catch: (cause) => new Unavailable({ cause }),
      })).map((a) => a.area),
    );
    const created = [];
    for (const area of chosen as AgentArea[]) {
      if (existing.has(area)) continue;
      created.push(
        yield* createAgent(store, ctx, {
          name: AREA_NAMES[area],
          instructions: `Você é o agente de ${AREA_NAMES[area]} da empresa.`,
          model: "simulated/scripted",
          area,
        }),
      );
    }
    return created;
  });
