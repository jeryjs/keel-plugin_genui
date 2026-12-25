// Runs actions for a block: Set locally, everything else through the host.
import type { Value } from "@genui/lang";
import type { HostAdapter } from "./host";
import { isAction, isObject } from "./values";

export async function runActions(host: HostAdapter, setValue: (name: string, value: Value) => void, list: readonly unknown[]): Promise<void> {
  for (const action of list) {
    if (!isAction(action)) continue;
    const a = action as unknown as Record<string, unknown>;
    try {
      switch (a.type) {
        case "set":
          setValue(String(a.name), a.value as Value);
          break;
        case "send":
          await host.send(String(a.text));
          break;
        case "queue":
          await host.queue(String(a.text));
          break;
        case "copy":
          host.notify((await host.copy(String(a.text))) ? "Copied" : "Couldn't copy", "info");
          break;
        case "openUrl": {
          const url = String(a.url);
          if (/^https?:\/\//i.test(url)) host.openUrl(url);
          else host.notify("Only http(s) links open: " + url, "error");
          break;
        }
        case "do":
          if (Array.isArray(a.actions)) await runActions(host, setValue, a.actions);
          break;
        default:
          // run/reset (phase 2/4) go to the bridge when it is wired.
          if (host.rpc !== null && isObject(a)) await host.rpc("action", a);
      }
    } catch (cause) {
      host.notify(cause instanceof Error ? cause.message : String(cause), "error");
    }
  }
}
