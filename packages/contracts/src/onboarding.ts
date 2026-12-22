import { oc } from "@orpc/contract";
import { z } from "zod";
import { agent, agentArea } from "./agents.ts";

/**
 * Onboarding com site e CNPJ (spec 105): ler a empresa, ver as áreas e conexões sugeridas com o motivo, criar a organização (basta estar
 * identificado) e ativar as áreas escolhidas como agentes (`agents.manage`).
 */
const cnae = z.object({ code: z.string(), description: z.string() });
export const companyProfile = z.object({
  cnpj: z.string().nullable(),
  website: z.string().nullable(),
  name: z.string(),
  company: z
    .object({
      legalName: z.string(),
      tradeName: z.string().nullable(),
      cnae: cnae.nullable(),
      secondaryCnaes: z.array(cnae).readonly(),
      size: z.string().nullable(),
      city: z.string().nullable(),
      state: z.string().nullable(),
      status: z.string().nullable(),
    })
    .nullable(),
  site: z
    .object({
      title: z.string().nullable(),
      description: z.string().nullable(),
      signals: z.array(z.string()).readonly(),
    })
    .nullable(),
});
const reason = z.object({ code: z.string(), detail: z.string() });
export const suggestions = z.object({
  areas: z.array(z.object({ area: agentArea, reasons: z.array(reason).readonly() })).readonly(),
  connections: z.array(z.object({ key: z.string(), reasons: z.array(reason).readonly() })).readonly(),
});
export type CompanyProfile = z.infer<typeof companyProfile>;
export type Suggestions = z.infer<typeof suggestions>;

const company = z.object({
  website: z.string().trim().max(300).nullable(),
  cnpj: z.string().trim().max(20).nullable(),
});

export const onboardingContract = {
  preview: oc.input(company).output(z.object({ profile: companyProfile, suggestions })),
  create: oc
    .input(
      company.extend({
        name: z.string().trim().max(120).nullable(),
        country: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .default("BR"),
      }),
    )
    .output(
      z.object({
        organizationId: z.uuid(),
        workspaceId: z.uuid(),
        name: z.string(),
        profile: companyProfile,
        suggestions,
      }),
    ),
  get: oc.output(
    z.object({
      name: z.string(),
      website: z.string().nullable(),
      taxId: z.string().nullable(),
      profile: companyProfile.nullable(),
      suggestions: suggestions.nullable(),
    }),
  ),
  /** Monta o time nas áreas escolhidas; quem gere times também o põe no organograma. Devolve só os agentes criados agora. */
  activate: oc
    .input(
      z.object({
        areas: z.array(agentArea).min(1).max(agentArea.options.length),
        /** Língua do nome, da função e das instruções. */
        locale: z.enum(["pt-BR", "en", "es"]).default("pt-BR"),
      }),
    )
    .output(z.array(agent)),
};
