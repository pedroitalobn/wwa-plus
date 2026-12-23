/** Por que um arquivo não pôde ser lido; os mesmos códigos da porta `DocumentReader`. */
export type FileProblem = "unsupported" | "empty" | "protected" | "broken" | "too_large" | "timeout";
export class UnreadableFile extends Error {
  readonly problem: FileProblem;
  constructor(problem: FileProblem) {
    super(problem);
    this.problem = problem;
  }
}
