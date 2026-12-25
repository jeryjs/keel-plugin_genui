// Keel server entry: answers block requests (queries, mutations, file reads, Send)
// over the plugin message channel, and registers the agent tools ui_check and
// ui_examples, whose promptGuidelines carry the always-on ```ui reference.
import { serveBridge, type BridgeHost } from "@genui/bridge/server";
import { referenceText, UI_CHECK_DESCRIPTION, UI_EXAMPLES_DESCRIPTION } from "@genui/catalog";
import gallery from "virtual:gallery";
import { checkSpec, examples, type ToolResult } from "./tools";

interface AgentTool {
  name: string;
  description: string;
  parameters: unknown;
  promptGuidelines?: string[];
  execute(callId: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
}

type Host = BridgeHost & {
  log(level: "info" | "error", ...args: unknown[]): void;
  onMessage(handler: (payload: unknown, from?: string) => void): () => void;
  sendTo(clientId: string, payload: unknown): void;
  broadcast(payload: unknown): void;
  registerAgentTool(tool: AgentTool): () => void;
};

const result = (r: ToolResult) => ({ content: [{ type: "text", text: r.text }], isError: r.isError });

export default {
  activate(host: Host) {
    const stop = serveBridge(host);
    const offCheck = host.registerAgentTool({
      name: "ui_check",
      description: UI_CHECK_DESCRIPTION,
      parameters: { type: "object", properties: { spec: { type: "string", description: "The ```ui block's body, or an ```app block's HTML" } }, required: ["spec"] },
      // Keel joins entries with spaces; one entry keeps the reference's newlines.
      promptGuidelines: [referenceText()],
      execute: async (_id, params) => result(await checkSpec(host, typeof params.spec === "string" ? params.spec : "")),
    });
    const offExamples = host.registerAgentTool({
      name: "ui_examples",
      description: UI_EXAMPLES_DESCRIPTION,
      parameters: { type: "object", properties: { names: { type: "array", items: { type: "string" }, description: "Component or group names" } }, required: ["names"] },
      execute: async (_id, params) => result(examples(Array.isArray(params.names) ? params.names.map(String) : [], gallery)),
    });
    host.log("info", "genui active");
    return () => {
      offCheck();
      offExamples();
      stop();
      host.log("info", "genui stopped");
    };
  },
};
