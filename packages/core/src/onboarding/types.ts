/** Onboarding com site e CNPJ (spec 105, fase E5-006). */
import type { AgentArea } from "../harness/types.ts";

/** O que um serviço de CNPJ devolve (dados públicos da Receita). */
export interface CnpjRecord {
  readonly legalName: string;
  readonly tradeName: string | null;
  readonly cnae: { readonly code: string; readonly description: string } | null;
  readonly secondaryCnaes: readonly { readonly code: string; readonly description: string }[];
  /** Porte (ME, EPP, DEMAIS). */
  readonly size: string | null;
  readonly city: string | null;
  readonly state: string | null;
  readonly status: string | null;
}

/** O que dá para ler da página inicial do site: título, descrição e sinais (plataformas e canais encontrados). */
export interface SiteRecord {
  readonly title: string | null;
  readonly description: string | null;
  readonly signals: readonly string[];
}

export interface CompanyProfile {
  readonly cnpj: string | null;
  readonly website: string | null;
  readonly name: string;
  readonly company: CnpjRecord | null;
  readonly site: SiteRecord | null;
}

/** Por que uma área ou conexão foi sugerida (código com o dado que levou a ela). */
export interface Reason {
  readonly code: string;
  readonly detail: string;
}

export interface Suggestions {
  readonly areas: readonly { readonly area: AgentArea; readonly reasons: readonly Reason[] }[];
  readonly connections: readonly { readonly key: string; readonly reasons: readonly Reason[] }[];
}

/** Porta para ler a empresa de fora: o CNPJ num serviço público e a página inicial do site. */
export interface CompanyLookup {
  cnpj(digits: string): Promise<CnpjRecord | null>;
  site(url: string): Promise<SiteRecord | null>;
}

/** O que a criação da organização grava (a função `wwa_create_organization` no banco). */
export interface NewOrganization {
  readonly name: string;
  readonly slug: string;
  readonly country: string;
  readonly website: string | null;
  readonly taxId: string | null;
  readonly profile: CompanyProfile;
  readonly suggestions: Suggestions;
}

/** O perfil guardado na organização do contexto; sem perfil quando ela não nasceu pelo onboarding. */
export interface OrganizationProfile {
  readonly name: string;
  readonly website: string | null;
  readonly taxId: string | null;
  readonly profile: CompanyProfile | null;
  readonly suggestions: Suggestions | null;
}
