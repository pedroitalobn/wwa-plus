import { connect } from "@nats-io/transport-node";
import type { MessagingHealth } from "@wwa/core";

/** Saúde da mensageria pelo NATS: conecta sem reconexão, faz `flush` e fecha. */
export function createNatsHealth(url: string, connectTimeoutMs = 1500): MessagingHealth {
  return {
    kind: "messaging",
    async check() {
      const connection = await connect({ servers: url, timeout: connectTimeoutMs, reconnect: false });
      try {
        await connection.flush();
      } finally {
        await connection.close().catch(() => undefined);
      }
    },
  };
}
