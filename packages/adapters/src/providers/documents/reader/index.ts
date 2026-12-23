import { Worker } from "node:worker_threads";
import { type DocumentReader, UnreadableDocument } from "@wwa/core";
import type { FileProblem } from "./problem.ts";

/**
 * Lê arquivos para o Cérebro (spec 097): PDF, Word, Excel, PowerPoint, CSV, HTML, Markdown e texto. Cada arquivo abre num trabalhador
 * próprio, com tempo e memória limitados.
 */
export function createDocumentReader(
  options: { timeoutMs?: number; memoryMb?: number; concurrency?: number } = {},
): DocumentReader {
  const { timeoutMs = 30_000, memoryMb = 384, concurrency = 2 } = options;
  let running = 0;
  const waiting: (() => void)[] = [];
  const open = (name: string, bytes: Uint8Array) =>
    new Promise<string>((resolve, reject) => {
      const worker = new Worker(new URL("./worker.ts", import.meta.url), {
        workerData: { name, bytes },
        resourceLimits: { maxOldGenerationSizeMb: memoryMb },
        // O trabalhador não recebe os segredos do processo.
        env: {},
        stdout: true,
        stderr: true,
      });
      const settle = (done: () => void) => {
        clearTimeout(timer);
        worker.removeAllListeners();
        worker.on("error", () => undefined);
        worker.terminate().catch(() => undefined);
        done();
      };
      const fail = (problem: FileProblem) => settle(() => reject(new UnreadableDocument(problem)));
      const timer = setTimeout(() => fail("timeout"), timeoutMs);
      worker.on("message", (m: { text: string } | { problem: FileProblem }) =>
        "text" in m ? settle(() => resolve(m.text)) : fail(m.problem),
      );
      worker.on("error", (e: { code?: string }) =>
        fail(e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "too_large" : "broken"),
      );
      worker.on("exit", () => fail("broken"));
    });
  return {
    async read({ name, bytes }) {
      while (running >= concurrency) await new Promise<void>((r) => waiting.push(r));
      running += 1;
      try {
        return await open(name, bytes);
      } finally {
        running -= 1;
        waiting.shift()?.();
      }
    },
  };
}
