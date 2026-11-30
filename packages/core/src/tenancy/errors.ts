import { Data } from "effect";

/** Sem identidade válida no pedido. */
export class Unauthenticated extends Data.TaggedError("Unauthenticated")<{}> {}

/** Não existe ou não está ao alcance de quem pediu (indistinguíveis de propósito). */
export class NotFound extends Data.TaggedError("NotFound")<{}> {}

/** O armazenamento não respondeu. `cause` fica só para log, nunca para a tela. */
export class Unavailable extends Data.TaggedError("Unavailable")<{ readonly cause: unknown }> {}

export type TenancyError = Unauthenticated | NotFound | Unavailable;
