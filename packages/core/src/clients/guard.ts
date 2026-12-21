const MASK = "[oculto]";
const PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bwwa_(?:live|test|at|rt|dc|code)_[0-9A-Za-z]{8,}/g,
  /\bwhsec_[0-9A-Za-z+/=_-]{8,}/g,
  /\beyJ[0-9A-Za-z_-]{8,}\.[0-9A-Za-z_-]{8,}(?:\.[0-9A-Za-z_-]*)?/g,
  /\b(?:sk|pk|rk)[-_][0-9A-Za-z_-]{16,}/g,
  /\bgh[pousr]_[0-9A-Za-z]{20,}|\bgithub_pat_[0-9A-Za-z_]{20,}/g,
  /\bxox[abeoprs]-[0-9A-Za-z-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
];

/**
 * Guarda final da resposta do servidor MCP (spec 116): o que sai vai para o modelo de terceiros, que repete e grava. Mascara o que parece
 * credencial, sem depender de cada ferramenta acertar.
 */
export function maskSecrets(text: string): string {
  let out = text;
  for (const pattern of PATTERNS) out = out.replace(pattern, MASK);
  return out
    .replace(/\b(Bearer|Basic)\s+[0-9A-Za-z._~+/=-]{8,}/gi, `$1 ${MASK}`)
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@"]*):[^\s/@"]+@/gi, `$1:${MASK}@`);
}
