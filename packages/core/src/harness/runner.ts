import type { ArtifactWrite } from "../artifacts/types.ts";
import { CURATION_RULES, CURATION_TOOLS } from "../brain/curation.ts";
import { routerText } from "../brain/recall.ts";
import type { NewSignal, SignalOutcome } from "../brain/signals.ts";
import { READING_RULES, READING_TOOLS } from "../brain/tools.ts";
import type { BrainEntry } from "../brain/types.ts";
import { actionFinding, conductBlocked, conductText, textFinding } from "../conduct/match.ts";
import type { MapProposal } from "../map/types.ts";
import type { MiniAppWrite } from "../miniapps/types.ts";
import { effortFor, pickModel, workOf } from "../models/curation.ts";
import { chooseNotes, notesText } from "../settings/notes.ts";
import { EXTERNAL_RULE } from "./external.ts";
import { canonicalJson, nextStep } from "./kernel.ts";
import { turnUsage } from "./pricing.ts";
import { type ReceiptSigner, sha256Base64Url } from "./receipts.ts";
import { askReviewer, outcomeOf, pickReviewers, type ReviewSubject, reviewMessages } from "./review.ts";
import { SPLIT_WORK, teamText } from "./team.ts";
import {
  type ClaimedRun,
  type CrossReview,
  type HarnessTool,
  LeaseLost,
  type ModelProvider,
  type RunQueue,
  WaitingForTeam,
  type WorkPart,
} from "./types.ts";

export interface RunnerDeps {
  readonly queue: RunQueue;
  readonly models: readonly ModelProvider[];
  readonly tools: readonly HarnessTool[];
  readonly worker: string;
  readonly leaseSeconds: number;
  /** Relógio das regras de horário (spec 073). */
  readonly now?: () => Date;
  readonly log?: (entry: Record<string, unknown>) => void;
  /** Assina os recibos das ações com efeito (spec 111); sem ele, uma ação com efeito faz a execução falhar. */
  readonly receipts?: ReceiptSigner;
  /**
   * Confere se a pessoa que começou a cadeia de quem pediu tem a permissão que a ferramenta exige (spec 152). Sem ele, ferramenta que
   * exige permissão é negada.
   */
  readonly permits?: (claim: ClaimedRun, permission: string) => Promise<boolean>;
  /** Modelos e apps da execução (specs 131 e 138), somados aos de cima. Sem ele, valem só `models` e `tools`. */
  readonly access?: (claim: ClaimedRun) => Promise<RunAccess>;
}
export interface RunAccess {
  readonly models: readonly ModelProvider[];
  readonly tools: readonly HarnessTool[];
}

/** Ferramenta negada pela cadeia de quem pediu: nunca passa do direito de quem começou. */
export const deniedOutput = (permission: string) =>
  `NEGADO: quem começou a cadeia não tem a permissão ${permission}; nada foi executado.`;

/** Execuções que leem texto de terceiros só alcançam as próprias ferramentas, com as próprias regras no fim das instruções. */
const CLOSED_SETS = {
  brain_reading: { tools: READING_TOOLS, rules: READING_RULES },
  brain_curation: { tools: CURATION_TOOLS, rules: CURATION_RULES },
} as const;

/** Mensagem que volta ao modelo quando a pessoa recusa (a ferramenta não roda). */
export const REFUSED_OUTPUT = "RECUSADO pela pessoa: nada foi executado.";

/**
 * Executa uma execução já pega até terminar, perder o aluguel ou ser cancelada. Cada passo vai para o diário antes do seguinte; em
 * qualquer momento outro trabalhador pode retomar pelo diário. Renova o aluguel em segundo plano.
 */
export async function executeRun(
  deps: RunnerDeps,
  claim: ClaimedRun,
): Promise<"completed" | "failed" | "canceled" | "escalated" | "awaiting_approval" | "waiting_team" | "lost"> {
  const abort = new AbortController();
  // Estado do aluguel atualizado pela renovação em segundo plano.
  const lease: { state: "ok" | "lost" | "canceled" } = { state: "ok" };
  const renew = async () => {
    const state = await deps.queue.heartbeat(claim.runId, claim.token, deps.leaseSeconds);
    if (state !== "ok") {
      lease.state = state;
      abort.abort();
    }
    return state === "ok";
  };
  const beat = setInterval(
    () => {
      renew().catch(() => undefined);
    },
    Math.max(1000, (deps.leaseSeconds * 1000) / 3),
  );
  const finishCanceled = async () => {
    await deps.queue
      .finish(claim.runId, claim.token, { status: "canceled", output: null, error: "cancelada" })
      .catch(() => undefined);
    return "canceled" as const;
  };
  try {
    const access = await deps.access?.(claim);
    const providers = [...(access?.models ?? []), ...deps.models];
    const pick = pickModel(
      claim.model,
      { area: claim.area, work: claim.work ?? workOf(claim.area) },
      providers.flatMap((p) => p.entries ?? []),
    );
    const modelId = pick?.entry.id ?? claim.model;
    const provider = providers.find((p) =>
      p.entries === undefined ? modelId.startsWith(`${p.id}/`) : p.entries.some((e) => e.id === modelId),
    );
    // Autonomia (spec 138): quem só consulta nem recebe ferramenta com efeito. As de exemplo ficam com o modelo de demonstração.
    const real = pick !== null && pick.entry.simulated !== true;
    // Quem lê uma fonte ou resolve um sinal do Cérebro só alcança as ferramentas disso: o texto é de terceiros (specs 097 e 117).
    const closed = claim.purpose === "task" ? null : CLOSED_SETS[claim.purpose];
    const offered = closed !== null ? closed.tools : [...deps.tools, ...(access?.tools ?? [])];
    const tools = offered.filter(
      (t) =>
        (t.areas === undefined || t.areas.includes(claim.area)) &&
        !(real && t.spec.sample === true) &&
        !(claim.autonomy === "read_only" && (t.spec.undo ?? "none") !== "one_click"),
    );
    // Aí, ferramenta que não existe só volta como desconhecida: um documento não pode gerar pedido de aprovação.
    const undoOf = (name: string) =>
      tools.find((t) => t.spec.name === name)?.spec.undo ?? (closed !== null ? "one_click" : "none");
    const work = claim.work ?? workOf(claim.area);
    /** Os dois revisores rodam ao mesmo tempo, cada um com o próprio pedido (spec 132). */
    const review = async (subject: ReviewSubject, skip: "budget" | null): Promise<CrossReview> => {
      const callId = subject.kind === "action" ? subject.call.id : null;
      const chosen =
        pick === null || skip !== null
          ? []
          : pickReviewers(
              pick.entry,
              work,
              providers.flatMap((p) => p.entries ?? []),
            );
      const asked = chosen.flatMap((entry) => {
        // O revisor de demonstração é atendido por quem atende o executor de demonstração.
        const by =
          entry.simulated === true ? provider : providers.find((p) => p.entries?.some((e) => e.id === entry.id));
        return by === undefined ? [] : [{ entry, provider: by }];
      });
      if (asked.length < 2) return { callId, outcome: "unavailable", why: skip ?? "vendors", opinions: [] };
      const messages = reviewMessages({
        task: claim.input,
        doneWhen: claim.doneWhen,
        subject,
        tool:
          subject.kind === "action"
            ? tools.find((t) => t.spec.name === subject.call.name)?.spec.description
            : undefined,
      });
      const opinions = await Promise.all(
        asked.map((r) => askReviewer({ ...r, effort: effortFor(r.entry, "high"), messages, signal: abort.signal })),
      );
      return { callId, outcome: outcomeOf(opinions), why: null, opinions };
    };
    const journal = await deps.queue.journal(claim.runId, claim.token);
    // O que o agente já sabe (spec 170). O diário guarda só quais anotações: quem pede para esquecer não deixa cópia ali.
    const asked = [claim.input, ...claim.history.slice(-2).map((h) => h.input ?? "")].join("\n");
    const notes = closed === null ? chooseNotes(await deps.queue.notes(claim.runId, claim.token), asked) : [];
    await deps.queue.append(claim.runId, claim.token, "resumed", {
      worker: deps.worker,
      claim: claim.token,
      ...(notes.length === 0 ? {} : { notes: notes.map((n) => n.id) }),
    });
    const extra = closed !== null ? closed.rules : routerText(await deps.queue.brainRouter(claim.runId, claim.token));
    const team =
      closed === null && tools.some((t) => t.spec.name === SPLIT_WORK)
        ? teamText(await deps.queue.team(claim.runId, claim.token))
        : "";
    // As regras da empresa (spec 073) vêm antes do agente. Quem só lê uma fonte não age nem responde a ninguém.
    const rules = closed === null ? claim.conduct : [];
    // App que saiu no meio da execução ainda tem resultado no diário: continua sendo texto de fora.
    const sourceOf = (name: string) => {
      const tool = offered.find((t) => t.spec.name === name);
      return tool === undefined ? (name.startsWith("app_") ? "app desconectado" : null) : (tool.source ?? null);
    };
    const outside = tools.some((t) => t.source !== undefined) ? EXTERNAL_RULE : "";
    const instructions = [conductText(rules), claim.instructions, notesText(notes), team, extra, outside]
      .filter((x) => x.trim() !== "")
      .join("\n\n");
    for (let guard = 0; guard < 10_000; guard += 1) {
      if (lease.state !== "ok") break;
      const step = nextStep({
        instructions,
        task: claim.input,
        journal,
        maxSteps: claim.maxSteps,
        budgetMicros: claim.budgetMicros,
        doneWhen: claim.doneWhen,
        history: claim.history,
        review: { actions: true, deliveries: claim.reviewDeliveries && closed === null },
        sourceOf,
        // Consulta e o que se desfaz com um clique não passam pelas regras: não saem da empresa.
        conductOf: (call) =>
          rules.length === 0 || undoOf(call.name) === "one_click"
            ? null
            : actionFinding(rules, call.arguments, deps.now?.() ?? new Date()),
        // "Sempre pergunta": o que mexe em algo espera aprovação, mesmo o que daria para limpar depois.
        undoOf: (name) => {
          const undo = undoOf(name);
          return claim.autonomy === "ask" && undo === "cleanup" ? "none" : undo;
        },
      });
      // Cancelada: nada novo começa. O que já rodou continua indo para o diário, com o recibo.
      const starts = ["call_model", "run_tools", "request_approval", "review"].includes(step.action);
      if (starts && !(await renew())) break;
      if (step.action === "review") {
        const data = await review(step.subject, step.skip);
        deps.log?.({ level: "info", msg: "revisão cruzada", run: claim.runId, outcome: data.outcome });
        const seq = await deps.queue.append(claim.runId, claim.token, "review", data);
        journal.push({ seq, kind: "review", data });
        continue;
      }
      if (step.action === "request_approval") {
        deps.log?.({ level: "info", msg: "aprovação pedida", run: claim.runId, tool: step.call.name });
        await deps.queue.requestApproval(claim.runId, claim.token, step.call, step.conduct ?? null);
        return "awaiting_approval";
      }
      if (step.action === "refuse_tool") {
        const data = { callId: step.call.id, name: step.call.name, output: REFUSED_OUTPUT, refused: true };
        const seq = await deps.queue.append(claim.runId, claim.token, "tool_result", data);
        journal.push({ seq, kind: "tool_result", data });
        continue;
      }
      if (step.action === "conduct_block") {
        deps.log?.({ level: "info", msg: "ação barrada por regra", run: claim.runId, tool: step.call.name });
        const output = conductBlocked(step.conduct);
        const data = { callId: step.call.id, name: step.call.name, output, refused: true, conduct: step.conduct };
        const seq = await deps.queue.append(claim.runId, claim.token, "tool_result", data);
        journal.push({ seq, kind: "tool_result", data });
        continue;
      }
      if (step.action === "issue_receipt") {
        if (deps.receipts === undefined) throw new Error("trabalhador sem chave de recibos");
        const signed = await deps.receipts.sign({
          version: 1,
          runId: claim.runId,
          callId: step.call.id,
          tool: step.call.name,
          undo: undoOf(step.call.name),
          argumentsSha256: await sha256Base64Url(canonicalJson(step.call.arguments)),
          resultSha256: await sha256Base64Url(step.output),
          approvalId: step.approval?.id ?? null,
          approvedBy: step.approval?.by ?? null,
          issuedAt: new Date().toISOString(),
        });
        const seq = await deps.queue.append(claim.runId, claim.token, "receipt", signed);
        journal.push({ seq, kind: "receipt", data: signed });
        continue;
      }
      if (step.action === "escalate") {
        deps.log?.({ level: "info", msg: "execução escalada", run: claim.runId, reason: step.escalation.reason });
        await deps.queue.finish(claim.runId, claim.token, {
          status: "escalated",
          output: null,
          error: null,
          escalation: step.escalation,
        });
        return "escalated";
      }
      if (step.action === "finish") {
        await deps.queue.finish(claim.runId, claim.token, {
          status: "completed",
          output: step.output,
          error: null,
          closing: step.closing,
          evidence: step.evidence,
        });
        return "completed";
      }
      if (step.action === "fail") {
        await deps.queue.finish(claim.runId, claim.token, { status: "failed", output: null, error: step.error });
        return "failed";
      }
      if (step.action === "verification_failed") {
        const data = { passed: false as const, expected: step.expected, seen: step.seen };
        const seq = await deps.queue.append(claim.runId, claim.token, "verification", data);
        journal.push({ seq, kind: "verification", data });
        continue;
      }
      if (step.action === "call_model") {
        // Mensagens direcionadas ao turno entram no diário antes de o modelo responder (spec 152).
        const steers = await deps.queue.takeSteers(claim.runId, claim.token);
        if (steers.length > 0) {
          for (const s of steers) journal.push({ seq: s.seq, kind: "steer", data: { body: s.body } });
          continue;
        }
        if (provider === undefined) {
          await deps.queue.finish(claim.runId, claim.token, {
            status: "failed",
            output: null,
            error: `modelo indisponível: ${claim.model}`,
          });
          return "failed";
        }
        const answer = await provider.complete({
          model: modelId,
          messages: step.messages,
          tools: tools.map((t) => t.spec),
          effort: pick?.effort ?? null,
          signal: abort.signal,
        });
        const conduct = textFinding(rules, answer.turn.text);
        const data = {
          turn: answer.turn,
          usage: turnUsage(modelId, answer.usage, pick?.entry.price),
          role: pick?.role ?? "executor",
          requested: modelId,
          model: answer.model ?? modelId,
          effort: pick?.effort ?? null,
          ...(answer.replay === undefined ? {} : { replay: { model: modelId, content: answer.replay } }),
          ...(conduct === null ? {} : { conduct }),
        } as const;
        const seq = await deps.queue.append(claim.runId, claim.token, "model_turn", data);
        journal.push({ seq, kind: "model_turn", data });
        continue;
      }
      for (const call of step.calls) {
        const tool = tools.find((t) => t.spec.name === call.name);
        // Ação com efeito só roda se der para emitir o recibo depois (spec 111).
        if (undoOf(call.name) !== "one_click" && deps.receipts === undefined)
          throw new Error("trabalhador sem chave de recibos");
        const required = tool?.spec.requires;
        if (required !== undefined && !(await (deps.permits?.(claim, required) ?? Promise.resolve(false)))) {
          const data = { callId: call.id, name: call.name, output: deniedOutput(required), refused: true };
          const seq = await deps.queue.append(claim.runId, claim.token, "tool_result", data);
          journal.push({ seq, kind: "tool_result", data });
          continue;
        }
        const context = {
          splitWork: async (parts: readonly WorkPart[]) => {
            const results = await deps.queue.split(claim.runId, claim.token, call.id, parts);
            if (results === null) throw new WaitingForTeam();
            return results;
          },
          delegate: (agentName: string, task: string) => deps.queue.delegate(claim.runId, claim.token, agentName, task),
          tableInsert: (table: string, values: Readonly<Record<string, unknown>>) =>
            deps.queue.tableInsert(claim.runId, claim.token, table, values),
          tables: () => deps.queue.tables(claim.runId, claim.token),
          tableRows: (tableId: string, max: number) => deps.queue.tableRows(claim.runId, claim.token, tableId, max),
          tableUpdate: (tableId: string, rowId: string, values: Readonly<Record<string, unknown>>) =>
            deps.queue.tableUpdate(claim.runId, claim.token, tableId, rowId, values),
          notes: () => deps.queue.notes(claim.runId, claim.token),
          remember: (content: string, replaces: string | null) =>
            deps.queue.remember(claim.runId, claim.token, content, replaces),
          files: () => deps.queue.files(claim.runId, claim.token),
          fileText: (fileId: string) => deps.queue.fileText(claim.runId, claim.token, fileId),
          mapPropose: (proposal: MapProposal) => deps.queue.mapPropose(claim.runId, claim.token, proposal),
          saveFile: (name: string, mime: string, content: string) =>
            deps.queue.saveFile(claim.runId, claim.token, name, mime, content),
          artifactWrite: (input: ArtifactWrite) => deps.queue.artifactWrite(claim.runId, claim.token, input),
          appWrite: (input: MiniAppWrite) => deps.queue.appWrite(claim.runId, claim.token, input),
          brainPart: () => deps.queue.brainPart(claim.runId, claim.token),
          brainWrite: (entries: readonly BrainEntry[]) => deps.queue.brainWrite(claim.runId, claim.token, entries),
          brainSearch: (terms: readonly string[]) => deps.queue.brainSearch(claim.runId, claim.token, terms),
          flagKnowledge: (signal: NewSignal) => deps.queue.flagKnowledge(claim.runId, claim.token, signal),
          signalPart: () => deps.queue.signalPart(claim.runId, claim.token),
          signalClose: (outcome: SignalOutcome) => deps.queue.signalClose(claim.runId, claim.token, outcome),
        };
        const output =
          tool === undefined
            ? `ferramenta desconhecida: ${call.name}`
            : await tool.run(call.arguments, abort.signal, context);
        const data = { callId: call.id, name: call.name, output };
        const seq = await deps.queue.append(claim.runId, claim.token, "tool_result", data);
        journal.push({ seq, kind: "tool_result", data });
      }
    }
    return lease.state === "canceled" ? await finishCanceled() : "lost";
  } catch (error) {
    if (error instanceof WaitingForTeam) return "waiting_team";
    // Uma gravação recusada pode ser cancelamento, não perda do aluguel: quem ainda tem a execução precisa encerrá-la.
    if (error instanceof LeaseLost && lease.state === "ok") await renew().catch(() => undefined);
    if (lease.state === "canceled") return finishCanceled();
    if (error instanceof LeaseLost || lease.state === "lost") return "lost";
    deps.log?.({ level: "error", msg: "execução falhou", run: claim.runId, error: String(error) });
    await deps.queue
      .finish(claim.runId, claim.token, {
        status: "failed",
        output: null,
        error: error instanceof Error ? error.message : "falha",
      })
      .catch(() => undefined);
    return "failed";
  } finally {
    clearInterval(beat);
    abort.abort();
  }
}

/** Uma rodada do trabalhador: pega uma execução e roda; `false` se não havia nada na fila. */
export async function runOnce(deps: RunnerDeps): Promise<boolean> {
  const claim = await deps.queue.claim(deps.worker, deps.leaseSeconds);
  if (claim === null) return false;
  deps.log?.({ level: "info", msg: "execução pega", run: claim.runId, token: claim.token });
  const outcome = await executeRun(deps, claim);
  deps.log?.({ level: "info", msg: "execução", run: claim.runId, outcome });
  return true;
}
