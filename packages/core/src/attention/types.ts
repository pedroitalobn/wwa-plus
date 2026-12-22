/** Fila de atenção (spec 135, doc 35): tudo o que espera uma pessoa agora, igual em todas as telas. */
import type { ApprovalRecord, CrossReview, Escalation, RunRecord } from "../harness/types.ts";

/** Uma execução que pode precisar da pessoa: esperando aprovação, travada ou a conferir. O banco já tira o que ela viu. */
export interface AttentionRun {
  readonly run: RunRecord;
  readonly agentName: string;
}

interface Base {
  /** Igual em toda leitura, para as telas reconhecerem o mesmo item. */
  readonly id: string;
  /** Desde quando espera. */
  readonly at: Date;
}
interface FromRun extends Base {
  readonly runId: string;
  readonly agentId: string;
  readonly agentName: string;
  readonly conversationId: string | null;
  readonly task: string;
}
export type AttentionItem =
  | (FromRun & { readonly kind: "approval"; readonly approval: ApprovalRecord })
  /** Ação que um assistente conectado pediu (spec 116). */
  | (Base & { readonly kind: "request"; readonly requestId: string })
  | (FromRun & { readonly kind: "failure"; readonly reason: Escalation["reason"] | "error" })
  | (Base & {
      readonly kind: "message";
      readonly conversationId: string;
      readonly title: string;
      readonly waiting: number;
    })
  | (FromRun & { readonly kind: "check"; readonly review: CrossReview["outcome"] | null })
  /** Correções do Cérebro e propostas do Mapa: um item cada, com a quantidade. */
  | (Base & { readonly kind: "knowledge" | "map"; readonly count: number });
