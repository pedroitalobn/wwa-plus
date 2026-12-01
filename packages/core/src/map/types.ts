/** Mapa Vivo básico (spec 100, fase E6-008). */
export const ENTITY_KINDS = ["cliente", "produto", "contrato", "processo", "pessoa"] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export interface MapEntity {
  readonly id: string;
  readonly kind: EntityKind;
  readonly name: string;
  readonly createdAt: Date;
}

/** Recibo de uma afirmação: quem afirmou e, quando foi um agente, a execução. Agente propõe; pessoa aceita. */
export interface MapReceipt {
  readonly status: "accepted" | "proposed" | "rejected";
  readonly sourceKind: "person" | "agent";
  readonly sourceId: string;
  readonly runId: string | null;
  readonly createdAt: Date;
}

export interface MapFact extends MapReceipt {
  readonly id: string;
  readonly entityId: string;
  readonly text: string;
}

export interface MapLink extends MapReceipt {
  readonly id: string;
  readonly fromId: string;
  readonly toId: string;
  readonly relation: string;
}

/** Proposta de um agente pela execução. */
export interface MapProposal {
  readonly kind: string;
  readonly name: string;
  readonly fact: string | null;
  readonly relation: string | null;
  readonly targetKind: string | null;
  readonly targetName: string | null;
}
export type MapProposeResult = { readonly status: "ok"; readonly entityId: string } | { readonly status: "invalid" };
