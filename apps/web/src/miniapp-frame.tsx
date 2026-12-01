import { usePreferences } from "@wwa/ui";
import { useEffect, useMemo, useRef } from "react";

/**
 * Runtime do mini app (spec 122): o código do agente roda num iframe com sandbox sem `allow-same-origin` (origem opaca, separada da
 * plataforma: sem cookies, sem armazenamento, sem acesso à página de fora) e CSP sem rede (`default-src 'none'`). A única saída é a ponte
 * `wwa.call(capacidade, método, dados)` por mensagens; quem aplica capacidades e permissões é a API. Erro técnico nunca entra no app: a
 * ponte devolve só um código.
 */
const TOKENS = [
  "--background",
  "--surface1",
  "--surface2",
  "--border",
  "--border-visible",
  "--text1",
  "--text2",
  "--text3",
  "--accent",
  "--on-accent",
  "--error",
  "--success",
] as const;

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

const BRIDGE = `(() => {
  let seq = 0;
  const pending = new Map();
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const m = event.data;
    if (!m || m.wwa !== 1 || !pending.has(m.id)) return;
    const p = pending.get(m.id);
    pending.delete(m.id);
    if (m.ok) p.resolve(m.result); else p.reject(new Error(m.error));
  });
  window.wwa = Object.freeze({
    call(capability, method, args) {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        window.parent.postMessage({ wwa: 1, id, capability, method, args }, "*");
      });
    },
  });
})();`;

const BASE = `
html { color-scheme: light dark; }
body { margin: 0; padding: 24px; background: var(--background); color: var(--text1);
  font: 16px/1.55 "General Sans", system-ui, sans-serif; }
h1 { margin: 0 0 8px; font-size: 28px; font-weight: 500; letter-spacing: -0.02em; }
p { margin: 0 0 12px; color: var(--text2); }
label { display: flex; flex-direction: column; gap: 4px; margin: 0 0 12px; font-size: 14px; color: var(--text2); }
input, select, textarea { font: inherit; color: var(--text1); background: var(--surface1); border: 1px solid var(--border-visible);
  border-radius: 14px; padding: 8px 12px; }
button { font: inherit; font-weight: 500; cursor: pointer; border: 0; border-radius: 999px; padding: 8px 20px; background: var(--accent);
  color: var(--on-accent); }
ul { padding-left: 20px; }
`;

export type BridgeCall = (capability: string, method: string, args: unknown) => Promise<unknown>;

export function MiniAppFrame({ source, call, title }: { source: string; call: BridgeCall; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { theme } = usePreferences();
  const callRef = useRef(call);
  callRef.current = call;

  // As cores do tema atual entram como variáveis: o app segue o Roxo ou o Papel sem acessar a página de fora.
  // biome-ignore lint/correctness/useExhaustiveDependencies: o tema muda as variáveis lidas do documento
  const doc = useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    const vars = TOKENS.map((t) => `${t}: ${style.getPropertyValue(t).trim()};`).join(" ");
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>:root { ${vars} } ${BASE}</style>
<script>${BRIDGE}</script></head><body>${source}</body></html>`;
  }, [source, theme]);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const target = frame.current?.contentWindow;
      if (target == null || event.source !== target) return;
      const m = event.data as { wwa?: unknown; id?: unknown; capability?: unknown; method?: unknown; args?: unknown };
      if (m?.wwa !== 1 || typeof m.id !== "number" || typeof m.capability !== "string" || typeof m.method !== "string")
        return;
      try {
        const result = await callRef.current(m.capability, m.method, m.args);
        target.postMessage({ wwa: 1, id: m.id, ok: true, result }, "*");
      } catch (error) {
        const code = (error as { code?: unknown }).code;
        target.postMessage({ wwa: 1, id: m.id, ok: false, error: typeof code === "string" ? code : "ERRO" }, "*");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <iframe
      ref={frame}
      title={title}
      data-testid="mini-app-frame"
      sandbox="allow-scripts"
      srcDoc={doc}
      className="h-[560px] w-full rounded-[20px] border border-[var(--border)] bg-[var(--background)]"
    />
  );
}
