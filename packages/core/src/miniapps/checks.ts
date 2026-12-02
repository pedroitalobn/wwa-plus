import { CAPABILITIES, type Capability, type Finding, RUNTIME_CAPABILITIES } from "./types.ts";

/**
 * Verificações antes de entregar (doc 31, "Verificações antes de entregar"), sem modelo: o manifesto declara só capacidades conhecidas e
 * disponíveis, pede exatamente o que o código usa (nem mais, nem menos) e o código não tenta rede direta nem scripts de fora. Cada falha
 * volta ao agente como ESPERADO × VISTO.
 */
export interface CheckFailure {
  readonly expected: string;
  readonly seen: string;
}

/** Capacidades que o código chama pela ponte: `wwa.call("banco", ...)`. */
export const usedCapabilities = (source: string) =>
  [...new Set([...source.matchAll(/wwa\.call\(\s*["'`]([a-z_]+)["'`]/g)].map((m) => m[1] ?? ""))].sort();

const NETWORK =
  /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|navigator\.sendBeacon|<script[^>]+\bsrc=|import\s*\(|<link[^>]+href=["']https?:|<iframe/i;

export function checkMiniApp(source: string, declared: readonly string[]): CheckFailure[] {
  const failures: CheckFailure[] = [];
  const caps = [...new Set(declared)].sort();
  const unknown = caps.filter((c) => !(CAPABILITIES as readonly string[]).includes(c));
  if (unknown.length > 0)
    failures.push({ expected: `capacidades do catálogo (${CAPABILITIES.join(", ")})`, seen: unknown.join(", ") });
  const unavailable = caps.filter(
    (c) => (CAPABILITIES as readonly string[]).includes(c) && !RUNTIME_CAPABILITIES.includes(c as Capability),
  );
  if (unavailable.length > 0)
    failures.push({
      expected: `capacidades do runtime (${RUNTIME_CAPABILITIES.join(", ")})`,
      seen: unavailable.join(", "),
    });
  const used = usedCapabilities(source);
  const missing = used.filter((c) => !caps.includes(c));
  if (missing.length > 0)
    failures.push({ expected: `manifesto com ${missing.join(", ")}`, seen: `código usa ${missing.join(", ")}` });
  const extra = caps.filter((c) => !used.includes(c));
  if (extra.length > 0)
    failures.push({ expected: "capacidades mínimas", seen: `manifesto pede ${extra.join(", ")} sem usar` });
  const net = NETWORK.exec(source);
  if (net !== null) failures.push({ expected: "sem rede direta (tudo pela ponte)", seen: net[0] });
  if (source.length > 100_000) failures.push({ expected: "até 100 mil caracteres", seen: `${source.length}` });
  return failures;
}

const mask = (text: string) =>
  text.length <= 4 ? "****" : `${text.slice(0, 2)}${"*".repeat(Math.min(8, text.length - 4))}${text.slice(-2)}`;

const cpfOk = (digits: string) => {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const dv = (len: number) => {
    const sum = [...digits.slice(0, len)].reduce((n, d, i) => n + Number(d) * (len + 1 - i), 0);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(digits[9]) && dv(10) === Number(digits[10]);
};
const luhn = (digits: string) => {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
};

/**
 * Checagem de dados sensíveis antes de publicar fora da empresa (doc 31): nada de dado pessoal de terceiros (CPF, e-mail, telefone,
 * cartão), valores internos ou segredos. Olha o código publicado e os registros do banco do app. Determinística e sem rede.
 */
export function sensitiveFindings(texts: readonly { where: string; text: string }[]): Finding[] {
  const found: Finding[] = [];
  const add = (kind: Finding["kind"], where: string, raw: string) => {
    if (!found.some((f) => f.kind === kind && f.where === where && f.excerpt === mask(raw)))
      found.push({ kind, where, excerpt: mask(raw) });
  };
  for (const { where, text } of texts) {
    for (const m of text.matchAll(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g))
      if (cpfOk(m[0].replace(/\D/g, ""))) add("cpf", where, m[0]);
    for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) add("email", where, m[0]);
    for (const m of text.matchAll(/(?:\+?55\s?)?\(?\b\d{2}\)?\s?9\d{4}-?\d{4}\b/g)) add("telefone", where, m[0]);
    for (const m of text.matchAll(/\b(?:\d[ -]?){13,19}\b/g)) {
      const digits = m[0].replace(/\D/g, "");
      // Prefixo de bandeira (Visa, Mastercard, Amex, Diners, Elo/Discover/Hipercard) + Luhn: número de pedido ou horário não passa.
      if (digits.length >= 13 && /^(?:4|5[1-5]|2[2-7]|3[47]|3[068]|6)/.test(digits) && luhn(digits))
        add("cartao", where, m[0]);
    }
    for (const m of text.matchAll(
      /\b(?:sk|pk|rk)[-_](?:live|test)?[-_]?[A-Za-z0-9]{16,}|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}|\bBearer\s+[A-Za-z0-9._-]{20,}|(?:api[_-]?key|senha|password|secret|token)\s*[:=]\s*["']?[^\s"',;]{6,}/gi,
    ))
      add("segredo", where, m[0]);
    for (const m of text.matchAll(/(?:custo|margem|sal[áa]rio|interno)[^\n]{0,30}?R\$\s?\d[\d.,]*/gi))
      add("valor", where, m[0]);
  }
  return found;
}

/** Segredo bloqueia a publicação; os outros achados pedem que a pessoa confirme que pode sair. */
export const blocksPublication = (findings: readonly Finding[]) => findings.some((f) => f.kind === "segredo");
