import { parentPort, workerData } from "node:worker_threads";
import { extractText, getDocumentProxy } from "unpdf";
import { toText } from "./formats.ts";
import { type FileProblem, UnreadableFile } from "./problem.ts";

/** Roda fora do processo principal, com memória limitada: um arquivo malfeito derruba só este trabalhador. */
const MAX_PAGES = 1_000;

async function pdfToText(bytes: Uint8Array): Promise<string> {
  try {
    const pdf = await getDocumentProxy(bytes, { stopAtErrors: false });
    if (pdf.numPages > MAX_PAGES) throw new UnreadableFile("too_large");
    const { text } = await extractText(pdf, { mergePages: false });
    return text.flatMap((t, i) => (t.trim() === "" ? [] : [`## Página ${i + 1}\n${t}`])).join("\n\n");
  } catch (error) {
    if (error instanceof UnreadableFile) throw error;
    throw new UnreadableFile((error as { name?: string }).name === "PasswordException" ? "protected" : "broken");
  }
}

const { name, bytes } = workerData as { name: string; bytes: Uint8Array };
type Answer = { text: string } | { problem: FileProblem };
let answer: Answer;
try {
  const text = toText(name, bytes) ?? (await pdfToText(bytes));
  answer = text.trim() === "" ? { problem: "empty" } : { text };
} catch (error) {
  answer = { problem: error instanceof UnreadableFile ? error.problem : "broken" };
}
parentPort?.postMessage(answer);
