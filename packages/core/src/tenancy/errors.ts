import { Data } from "effect";

/** Sem identidade válida no pedido. */
export class Unauthenticated extends Data.TaggedError("Unauthenticated")<{}> {}

/** Não existe ou não está ao alcance de quem pediu (indistinguíveis de propósito). */
export class NotFound extends Data.TaggedError("NotFound")<{}> {}

/** O armazenamento não respondeu. `cause` fica só para log, nunca para a tela. */
export class Unavailable extends Data.TaggedError("Unavailable")<{ readonly cause: unknown }> {}

/** A organização exige 2FA e a pessoa ainda não ligou (spec 003). */
export class TwoFactorRequired extends Data.TaggedError("TwoFactorRequired")<{}> {}

/** Membro sem permissão para a ação (até `authz.can()`, spec 004). */
export class Forbidden extends Data.TaggedError("Forbidden")<{}> {}

/** Entrada inválida para a regra de negócio (ex.: permissão fora do catálogo, nome vazio). */
export class InvalidInput extends Data.TaggedError("InvalidInput")<{ readonly field: string }> {}

export type TenancyError = Unauthenticated | NotFound | Unavailable | TwoFactorRequired | Forbidden | InvalidInput;
