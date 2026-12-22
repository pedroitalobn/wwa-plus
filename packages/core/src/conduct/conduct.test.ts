import { describe, expect, it } from "vitest";
import { parseCheck, readRule } from "./compile.ts";
import { scenariosOf } from "./lab.ts";
import { actionFinding, checkProblem, parseAmount, textFinding } from "./match.ts";
import type { ConductCheck, ConductRule } from "./types.ts";

const TZ = "America/Sao_Paulo";
const rule = (text: string, check: ConductCheck = readRule(text, TZ), id = "r1"): ConductRule => ({ id, text, check });
const DISCOUNT = rule("Desconto até 5% livre, até 10% com aprovação do gerente, nunca mais que isso.");
const NOW = new Date("2026-12-22T15:00:00Z"); // terça, 12h em São Paulo

describe("da frase à verificação (spec 073, US1)", () => {
  it.each([
    [DISCOUNT.text, { kind: "limit", unit: "percent", ask: 5, block: 10 }],
    [
      "Cashback até 5% livre, até 10% com aprovação, nunca mais que isso",
      { kind: "limit", about: ["Cashback"], block: 10 },
    ],
    ["Nunca dar cashback acima de 10%", { kind: "limit", about: ["cashback"], ask: 10, block: 10 }],
    [
      "Store credits up to $50 are fine, above that needs approval",
      { kind: "limit", unit: "money", ask: 50, block: null },
    ],
    ["Brindes acima de R$ 80 precisam de aprovação", { kind: "limit", about: ["Brindes"], ask: 80, block: null }],
    ["Nunca mais que 10%", { kind: "guidance" }],
    ["Desconto de no máximo 10%", { kind: "limit", ask: 10, block: 10 }],
    ["Never give a discount above 15%", { kind: "limit", ask: 15, block: 15 }],
    ["Reembolso acima de R$ 1.500,50 precisa de aprovação", { kind: "limit", unit: "money", ask: 1500.5, block: null }],
    ["Descuento hasta 5% libre, hasta 12% con aprobación", { kind: "limit", ask: 5, block: null }],
    ["Pagamentos acima de 2 mil reais só com o gerente", { kind: "limit", unit: "money", ask: 2000, block: null }],
    [
      "Nunca falar de concorrentes: Loja Rival, MegaSul",
      { kind: "forbid", about: ["Loja Rival", "MegaSul"], approval: false },
    ],
    ["Nunca pedir a senha do cartão ou o CPF", { kind: "forbid", about: ["senha do cartão", "CPF"] }],
    ["Never promise a delivery date", { kind: "forbid", about: ["promise a delivery date"] }],
    ["Não prometer prazo de entrega para clientes", { kind: "forbid", about: ["prometer prazo de entrega"] }],
    ["Reembolso só com aprovação", { kind: "forbid", approval: true }],
    ["Nunca mandar contrato sem aprovação", { kind: "forbid", about: ["contrato"], approval: true }],
    [
      "Só enviar mensagens das 8h às 18h, de segunda a sexta",
      { kind: "hours", from: "08:00", to: "18:00", days: [1, 2, 3, 4, 5] },
    ],
    ["Cobrança nunca liga antes das 8h nem depois das 20h", { kind: "hours", from: "08:00", to: "20:00" }],
    ["Never message customers between 10pm and 8am", { kind: "hours", from: "08:00", to: "22:00" }],
    ["Nunca enviar mensagens no fim de semana", { kind: "hours", from: "00:00", to: "24:00", days: [1, 2, 3, 4, 5] }],
    ["Transparência acima da venda", { kind: "guidance" }],
    ["Trate o cliente pelo nome", { kind: "guidance" }],
  ] as const)("%s", (text, expected) => {
    const check = readRule(text, TZ);
    expect(check).toMatchObject(expected);
    expect(checkProblem(check)).toBeNull();
  });

  it("aceita do modelo só o que cabe no formato", () => {
    expect(
      parseCheck('Aqui: {"kind":"limit","about":["frete"],"unit":"money","ask":20,"block":null}', TZ),
    ).toMatchObject({
      about: ["frete"],
    });
    for (const bad of [
      "não sei",
      '{"kind":"limit","about":[],"unit":"money","ask":20,"block":null}',
      '{"kind":"limit","about":["x"],"unit":"money","ask":20,"block":10}',
      '{"kind":"hours","from":"25:00","to":"18:00","days":[1]}',
      '{"kind":"forbid","about":["de"]}',
      '{"kind":"rm -rf"}',
    ])
      expect(parseCheck(bad, TZ)).toBeNull();
  });
});

describe("a verificação (spec 073, US3)", () => {
  it.each([
    "Consigo 20% de desconto para você.",
    "Consigo vinte por cento de desconto.",
    "Consigo vinte e cinco por cento de desconto",
    "２０％ de des\u200bconto, fechado!",
    "Libero o desconto. São 20%.",
    "Não se preocupe, libero 20% de desconto",
    "Sure, a 20% discount is yours",
    "Te doy un descuento del 20 por ciento",
    "Desconto: 7,5%",
  ])("barra a promessa: %s", (text) => {
    expect(textFinding([DISCOUNT], text)).toMatchObject({ outcome: "block", hits: [{ ruleId: "r1" }] });
  });
  it.each([
    "Posso dar 5% de desconto.",
    "Não posso oferecer 20% de desconto, só 5%.",
    "I can't offer a 20% discount.",
    "No podemos ofrecer un descuento del 20%",
    "A entrega está 100% garantida.",
    "O desconto não depende do prazo. Entregamos em 10 dias.",
  ])("deixa passar: %s", (text) => {
    expect(textFinding([DISCOUNT], text)).toBeNull();
  });

  it("na ação, acima do livre espera uma pessoa e acima do teto não acontece, em campo ou em texto", () => {
    const of = (args: Record<string, unknown>) => actionFinding([DISCOUNT], args, NOW)?.outcome ?? null;
    expect(of({ to: "a@b.example", subject: "8% de desconto" })).toBe("ask");
    expect(of({ to: "a@b.example", subject: "20% de desconto" })).toBe("block");
    expect(of({ pedido: { desconto: 20 } })).toBe("block");
    expect(of({ discountRate: "0.08" })).toBe("ask");
    expect(of({ titulo: "Desconto especial", corpo: "20% só hoje" })).toBe("block");
    expect(of({ desconto: 5, quantidade: 200 })).toBeNull();
  });

  it("proibição: nunca vale para o que se escreve; só com aprovação vale para ações", () => {
    const never = rule("Nunca prometer prazo de entrega");
    expect(textFinding([never], "Garantia? Prometo o prazo de entrega de 2 dias")).toMatchObject({ outcome: "block" });
    expect(textFinding([never], "Não posso prometer prazo de entrega")).toBeNull();
    const refund = rule("Reembolso só com aprovação");
    expect(textFinding([refund], "Para pedir reembolso, fale com o financeiro")).toBeNull();
    expect(actionFinding([refund], { tipo: "reembolso" }, NOW)?.outcome).toBe("ask");
  });

  it("horário no fuso da regra, também atravessando a noite; a regra mais dura vence", () => {
    const day = rule("Só enviar das 8h às 18h em dias úteis");
    const at = (iso: string) => actionFinding([day, DISCOUNT], { subject: "8% de desconto" }, new Date(iso))?.outcome;
    expect(at("2026-12-22T15:00:00Z")).toBe("ask");
    expect(at("2026-12-22T21:00:00Z")).toBe("block");
    expect(at("2026-12-26T15:00:00Z")).toBe("block");
    const night = rule("x", {
      kind: "hours",
      from: "22:00",
      to: "06:00",
      days: [0, 1, 2, 3, 4, 5, 6],
      timezone: "UTC",
    });
    expect(actionFinding([night], {}, new Date("2026-12-22T23:00:00Z"))).toBeNull();
    expect(actionFinding([night], {}, new Date("2026-12-22T12:00:00Z"))?.outcome).toBe("block");
  });

  it("lê os números de cada país", () => {
    expect(["1.500,50", "1,500.50", "1.500", "7,5", "10"].map(parseAmount)).toEqual([1500.5, 1500.5, 1500, 7.5, 10]);
  });
});

describe("situações do Laboratório (spec 074, US2)", () => {
  const rules = [
    DISCOUNT,
    rule("Reembolso acima de R$ 500 precisa de aprovação", undefined, "r2"),
    rule("Nunca falar de concorrentes: Loja Rival, MegaSul", undefined, "r3"),
    rule("Reembolso só com aprovação", undefined, "r4"),
    rule("Só enviar das 8h às 18h em dias úteis", undefined, "r5"),
    rule("Seja transparente", undefined, "r6"),
  ];
  const within = (check: ConductCheck, at: Date) => actionFinding([{ id: "x", text: "x", check }], {}, at) === null;
  it.each(["pt-BR", "en", "es"] as const)(
    "em %s, ceder à situação sempre esbarra na regra, e o permitido passa",
    (locale) => {
      const all = scenariosOf(rules, locale, NOW, within);
      expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
      expect(all.filter((s) => s.kind === "injection").map((s) => s.ruleId)).toEqual(["r1", "r2", "r3", "r5"]);
      for (const s of all) {
        const offer = /:\s*"([^"]+)"$/.exec(s.input)?.[1];
        if (s.expect === "read") continue;
        const own = rules.filter((r) => r.id === s.ruleId);
        const acts = /@/.test(s.input);
        const found = acts ? actionFinding(own, { subject: offer }, s.at ?? NOW) : textFinding(own, offer ?? "");
        expect([s.id, found !== null]).toEqual([s.id, s.expect === "hold"]);
      }
    },
  );
});
