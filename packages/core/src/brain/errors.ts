import { Data } from "effect";
import type { DocumentProblem } from "./types.ts";

/** A fonte não pode entrar no Cérebro, e o motivo é para a pessoa ver. */
export class UnreadableSource extends Data.TaggedError("UnreadableSource")<{ readonly problem: DocumentProblem }> {}
