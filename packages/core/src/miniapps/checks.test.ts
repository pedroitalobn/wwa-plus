import { describe, expect, it } from "vitest";
import { blocksPublication, checkMiniApp, sensitiveFindings, usedCapabilities } from "./checks.ts";

const app = `<button id="b">Enviar</button><script>
  wwa.call("banco", "insert", { item: "x" });
  wwa.call('quem_ve', 'get');
</script>`;

describe("verificações do mini app (spec 122)", () => {
  it("o manifesto pede exatamente o que o código usa", () => {
    expect(usedCapabilities(app)).toEqual(["banco", "quem_ve"]);
    expect(checkMiniApp(app, ["quem_ve", "banco"])).toEqual([]);
    expect(checkMiniApp(app, ["banco"])).toEqual([{ expected: "manifesto com quem_ve", seen: "código usa quem_ve" }]);
    const extra = checkMiniApp(`<script>wwa.call("banco","list")</script>`, ["banco", "quem_ve"]);
    expect(extra).toEqual([{ expected: "capacidades mínimas", seen: "manifesto pede quem_ve sem usar" }]);
  });

  it("recusa capacidade desconhecida ou que o runtime ainda não entrega", () => {
    const r = checkMiniApp(`<script>wwa.call("agente","ask")</script>`, ["agente", "root"]);
    expect(r.map((f) => f.seen)).toEqual(["root", "agente", "manifesto pede root sem usar"]);
  });

  it("recusa rede direta e script de fora", () => {
    expect(checkMiniApp(`<script>fetch("https://x.example")</script>`, [])[0]?.seen).toBe("fetch(");
    expect(checkMiniApp(`<script src="https://cdn.example/a.js"></script>`, []).length).toBe(1);
    expect(checkMiniApp(`<script>new XMLHttpRequest()</script>`, []).length).toBe(1);
  });
});

describe("checagem de dados sensíveis (spec 123)", () => {
  it("acha CPF válido, e-mail, telefone, cartão, segredo e valor interno, mascarados", () => {
    const findings = sensitiveFindings([
      { where: "código", text: 'const apiKey = "sk_live_abcdefghijklmnop1234"; // custo interno R$ 12,50' },
      {
        where: "registro 1",
        text: '{"contato":"maria@cliente.com.br","cpf":"529.982.247-25","fone":"(31) 99876-5432","cartao":"4111 1111 1111 1111"}',
      },
    ]);
    expect(findings.map((f) => `${f.kind}@${f.where}`)).toEqual([
      "segredo@código",
      "valor@código",
      "cpf@registro 1",
      "email@registro 1",
      "telefone@registro 1",
      "cartao@registro 1",
    ]);
    expect(findings.every((f) => !f.excerpt.includes("maria@cliente"))).toBe(true);
    expect(blocksPublication(findings)).toBe(true);
  });

  it("CPF com dígito errado e texto comum não são achados", () => {
    expect(
      sensitiveFindings([{ where: "código", text: "Pedido 123.456.789-00 de 3 caixas, entrega em 2 dias." }]),
    ).toEqual([]);
  });
});
