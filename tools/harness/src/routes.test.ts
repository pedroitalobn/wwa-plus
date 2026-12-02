import { describe, expect, it } from "vitest";
import { apiFindings, cliCommands, routeFindings, routerPaths } from "./routes.ts";

describe("rotas em inglês (ADR 101)", () => {
  it("aceita o vocabulário, parâmetros e a raiz; aponta a palavra em português", () => {
    expect(routeFindings("r", ["/", "/settings/defaults", "/p/$token", "/sign-in"])).toEqual([]);
    expect(routeFindings("r", ["/ajustes/memoria", "/sign-in"])).toEqual([
      { where: "r", name: "/ajustes/memoria", word: "ajustes" },
      { where: "r", name: "/ajustes/memoria", word: "memoria" },
    ]);
  });

  it("lê os caminhos do roteador e os comandos da CLI", () => {
    expect(routerPaths('createRoute({ path: "/agents", component: A }); path: "/p/$token"')).toEqual([
      "/agents",
      "/p/$token",
    ]);
    expect(cliCommands('if (command === "context") {} if (command === "me")')).toEqual(["/context", "/me"]);
  });

  it("acha palavra em português em nome da API, sem confundir com texto de comentário em outra palavra", () => {
    expect(apiFindings("c", "export const x = { batedor: oc.input() }").map((f) => f.word)).toEqual(["batedor"]);
    expect(apiFindings("c", 'z.enum(["link", "scout"]); batedorQuery: z.string()').map((f) => f.word)).toEqual([
      "batedor",
    ]);
    expect(apiFindings("c", 'z.enum(["link", "scout"]); scoutQuery: z.string()')).toEqual([]);
    expect(
      apiFindings("c", "/** Tudo exige que os agentes tenham acesso. */\n// agentes do workspace\nconst a = 1;"),
    ).toEqual([]);
  });
});
