import { Data } from "effect";
import type { CreditsExhausted } from "../billing/errors.ts";
import type { UnreadableSource } from "../brain/errors.ts";
import type { ScrapeErrorCode } from "./types.ts";

/** URL recusada antes de raspar: forma inválida ou destino interno. */
export class InvalidUrl extends Data.TaggedError("InvalidUrl")<{ readonly reason: "invalid" | "internal" }> {}

/** Entrada de perfil de proxy inválida (ex.: SOCKS5 com usuário e senha). */
export class InvalidProxy extends Data.TaggedError("InvalidProxy")<{
  readonly reason: "socks5Auth" | "host" | "port" | "name";
}> {}

/** Perfil com o mesmo nome no workspace e ambiente. */
export class Conflict extends Data.TaggedError("Conflict")<{}> {}

/** O motor de raspagem falhou de um jeito conhecido. */
export class ScrapeFailed extends Data.TaggedError("ScrapeFailed")<{ readonly code: ScrapeErrorCode }> {}

export type WebError = InvalidUrl | InvalidProxy | Conflict | ScrapeFailed | CreditsExhausted | UnreadableSource;
