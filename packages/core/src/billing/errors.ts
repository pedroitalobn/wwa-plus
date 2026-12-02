import { Data } from "effect";

/** Sem créditos no ciclo para o recurso de plataforma (spec 005, FR-005). */
export class CreditsExhausted extends Data.TaggedError("CreditsExhausted")<{ readonly resource: string }> {}
