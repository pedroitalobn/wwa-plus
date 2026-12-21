import { describe, expect, it } from "vitest";
import { guessArea, guideDraft, questionsFor, suggestApps } from "./guide.ts";
import type { AppEntry } from "./types.ts";

const apps: AppEntry[] = [
  { id: "notion", name: "Notion", url: "https://notion.test/mcp", works: ["documents"], hints: ["notion"] },
  { id: "zap", name: "WhatsApp", url: null, works: ["service"], hints: ["whatsapp"] },
  { id: "chat", name: "Chat", url: "https://chat.test/mcp", works: ["service"], hints: ["chat"] },
];
const suggested = (objective: string, id: string) =>
  questionsFor("analysis", objective).find((q) => q.id === id)?.suggested;

describe("criação guiada pelas regras (spec 138)", () => {
  it("acha a área pelo objetivo nos três idiomas e cai na reserva quando nada aponta", () => {
    expect(guessArea("Acompanhar boletos vencidos", "chefe")).toBe("financas");
    expect(guessArea("Answer customer questions about orders", "chefe")).toBe("atendimento");
    expect(guessArea("Revisar contratos con cláusulas de riesgo", "chefe")).toBe("juridico");
    expect(guessArea("zzz", "chefe")).toBe("chefe");
  });

  it("quem pede para ver antes de enviar recebe a sugestão de perguntar antes", () => {
    expect(suggested("Conciliar o caixa do mês", "autonomy")).toBe("undoable");
    for (const objective of [
      "Preparar a cobrança e me mostrar antes de enviar",
      "Prepare each reminder and show it to me before sending",
      "Preparar el mensaje y mostrármelo antes de enviar",
    ])
      expect(suggested(objective, "autonomy"), objective).toBe("ask");
  });

  it("o app citado vem primeiro, mesmo em breve; os úteis para o trabalho completam", () => {
    expect(suggestApps("Atender clientes pelo WhatsApp", "service", apps)).toEqual(["zap", "chat"]);
  });

  it("o que a pessoa respondeu vale sobre a sugestão e entra nas instruções", () => {
    const base = { objective: "Atender clientes sobre trocas", locale: "pt-BR", apps, fallbackArea: "chefe" } as const;
    const draft = guideDraft({ ...base, answers: { autonomy: "read_only", audience: "me" } });
    expect(draft.answers).toEqual({ audience: "me", autonomy: "read_only", style: "balanced" });
    expect(draft.instructions).toContain("Você só consulta e responde.");
    expect(guideDraft({ ...base, answers: {} }).instructions).not.toContain("Você só consulta e responde.");
  });
});
