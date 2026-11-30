export const OWNERS = ["nucleo-plataforma", "frente-desktop", "frente-web", "frente-cloud", "frente-mobile"] as const;
export const KINDS = ["app", "package"] as const;

export interface ManifestFinding {
  path: string;
  problem: string;
  fix: string;
}

/** Confere propósito e dono de um app ou pacote (FR-002). */
export function checkManifest(
  path: string,
  manifest: unknown,
  expectedKind: (typeof KINDS)[number],
): ManifestFinding[] {
  const findings: ManifestFinding[] = [];
  const m = (typeof manifest === "object" && manifest !== null ? manifest : {}) as Record<string, unknown>;
  const wwa = (typeof m.wwa === "object" && m.wwa !== null ? m.wwa : {}) as Record<string, unknown>;
  const prefix = expectedKind === "app" ? "@wwa/app-" : "@wwa/";
  if (typeof m.name !== "string" || !m.name.startsWith(prefix)) {
    findings.push({
      path,
      problem: `nome precisa começar com ${prefix}`,
      fix: `defina "name": "${prefix}<nome>" no package.json`,
    });
  }
  if (typeof m.description !== "string" || m.description.trim().length < 10) {
    findings.push({
      path,
      problem: "falta o propósito em uma linha",
      fix: 'escreva "description" com o que este código faz',
    });
  }
  if (typeof wwa.owner !== "string" || !(OWNERS as readonly string[]).includes(wwa.owner)) {
    findings.push({
      path,
      problem: "falta o dono (wwa.owner)",
      fix: `use um destes em "wwa.owner": ${OWNERS.join(", ")}`,
    });
  }
  if (wwa.kind !== expectedKind) {
    findings.push({
      path,
      problem: `wwa.kind deveria ser "${expectedKind}"`,
      fix: `defina "wwa": { "kind": "${expectedKind}" }`,
    });
  }
  return findings;
}
