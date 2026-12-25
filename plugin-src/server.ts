// Keel server entry: answers block requests (queries, mutations, file reads, Send)
// over the plugin message channel. Agent tools arrive in phase 6.
import { serveBridge, type BridgeHost } from "@genui/bridge/server";

type Host = BridgeHost & {
  log(level: "info", ...args: unknown[]): void;
  onMessage(handler: (payload: unknown, from?: string) => void): () => void;
  sendTo(clientId: string, payload: unknown): void;
  broadcast(payload: unknown): void;
};

export default {
  activate(host: Host) {
    const stop = serveBridge(host);
    host.log("info", "genui active");
    return () => {
      stop();
      host.log("info", "genui stopped");
    };
  },
};
