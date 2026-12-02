import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { createNote, resolveAuthorizedTenant, updateNote } from "../tenancy/programs.ts";
import type { SecretBox } from "../web/types.ts";
import { createWebhookEndpoint, dispatchWebhooks, hmacHex, listWebhooks, redeliverWebhook } from "./programs.ts";

const box: SecretBox = {
  seal: async (v) => `v1.${Buffer.from(v).toString("base64url")}.x`,
  open: async (v) => Buffer.from(v.split(".")[1] ?? "", "base64url").toString(),
};
const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tag = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};

function setup() {
  let clock = new Date("2026-12-01T12:00:00Z");
  const store = createMemoryTenancyStore(DEV_SEED, () => clock);
  const sent: { url: string; body: string; headers: Record<string, string> }[] = [];
  let reply = 200;
  const sender = {
    send: async (input: { url: string; body: string; headers: Readonly<Record<string, string>> }) => {
      sent.push({ url: input.url, body: input.body, headers: { ...input.headers } });
      return { status: reply };
    },
  };
  const dispatch = () => dispatchWebhooks({ queue: store.webhooks, box, sender, now: () => clock });
  return {
    store,
    sent,
    dispatch,
    setReply: (s: number) => {
      reply = s;
    },
    advance: (ms: number) => {
      clock = new Date(clock.getTime() + ms);
    },
  };
}

describe("webhooks assinados (spec 007)", () => {
  it("evento da anotação vira entrega assinada; o receptor confere a assinatura com o segredo", async () => {
    const { store, sent, dispatch } = setup();
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "notes.write"),
    );
    const { endpoint, secret } = await ok(
      createWebhookEndpoint({ store, box, allowInternal: false }, ctx, {
        url: "https://hooks.example.com/wwa",
        events: ["note.created"],
      }),
    );
    expect(secret).toMatch(/^whsec_[0-9A-Za-z]{32}$/);
    const note = await ok(createNote(store, ctx, { title: "Novo pedido", body: "" }));
    await ok(updateNote(store, ctx, note.id, { title: "Mudou" })); // note.updated não é assinado por este endpoint
    expect(await dispatch()).toBe(1);
    const [delivery] = sent;
    expect(delivery?.url).toBe(endpoint.url);
    const body = JSON.parse(delivery?.body ?? "{}") as { type: string; data: { id: string; title: string } };
    expect(body).toMatchObject({ type: "note.created", data: { id: note.id, title: "Novo pedido" } });
    const [t, v1] = (delivery?.headers["wwa-signature"] ?? "").split(",").map((p) => p.split("=")[1]);
    expect(v1).toBe(await hmacHex(secret, `${t}.${delivery?.body}`));
    expect(delivery?.headers["wwa-event"]).toBe("note.created");
    const { deliveries } = await ok(listWebhooks(store, ctx));
    expect(deliveries[0]).toMatchObject({ status: "delivered", attempts: 1, lastStatusCode: 200 });
  });

  it("falha volta para a fila com espera crescente; depois de 6 tentativas desiste; reenvio manual recoloca", async () => {
    const { store, sent, dispatch, setReply, advance } = setup();
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "notes.write"),
    );
    await ok(
      createWebhookEndpoint({ store, box, allowInternal: false }, ctx, {
        url: "https://hooks.example.com/x",
        events: ["note.created"],
      }),
    );
    await ok(createNote(store, ctx, { title: "A", body: "" }));
    setReply(500);
    expect(await dispatch()).toBe(1);
    expect(await dispatch()).toBe(0); // espera 1 min antes da próxima
    advance(59_000);
    expect(await dispatch()).toBe(0);
    advance(2_000);
    expect(await dispatch()).toBe(1);
    for (const wait of [5, 30, 120, 720].map((m) => m * 60_000 + 1000)) {
      advance(wait);
      await dispatch();
    }
    const { deliveries } = await ok(listWebhooks(store, ctx));
    expect(deliveries[0]).toMatchObject({ status: "failed", attempts: 6, lastError: "HTTP 500" });
    expect(sent).toHaveLength(6);
    setReply(204);
    await ok(redeliverWebhook(store, ctx, deliveries[0]?.id ?? ""));
    expect(await dispatch()).toBe(1);
    expect((await ok(listWebhooks(store, ctx))).deliveries[0]?.status).toBe("delivered");
  });

  it("destino interno ou http só fora de produção; eventos fora do catálogo recusados", async () => {
    const { store } = setup();
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "notes.write"),
    );
    const create = (url: string, allowInternal: boolean, events = ["note.created"]) =>
      tag(createWebhookEndpoint({ store, box, allowInternal }, ctx, { url, events }));
    expect(await create("http://169.254.169.254/latest", false)).toBe("InvalidInput");
    expect(await create("http://hooks.example.com/x", false)).toBe("InvalidInput");
    expect(await create("http://127.0.0.1:9999/x", true)).toBe("Success");
    expect(await create("https://hooks.example.com/x", false, ["tudo.liberado"])).toBe("InvalidInput");
  });
});
