// Actions the data runtime does not own (Send, Queue, Copy, OpenUrl) go to
// the host here; Set, Reset, Run and Do run in lang's DataRuntime, so there
// is one action path. Returning false counts as a failure inside Do.
import type { Action, ForwardAction } from "@genui/lang";
import type { HostAdapter } from "./host";

export function forwardTo(host: HostAdapter, answer: (text: string) => Promise<void>): ForwardAction {
  return async (action: Action) => {
    const a = action as unknown as Record<string, unknown>;
    try {
      switch (a.type) {
        case "send":
          await answer(String(a.text));
          return true;
        case "queue":
          await host.queue(String(a.text));
          return true;
        case "copy": {
          const ok = await host.copy(String(a.text));
          host.notify(ok ? "Copied" : "Couldn't copy", ok ? "info" : "error");
          return ok;
        }
        case "openUrl": {
          const url = String(a.url);
          if (/^https?:\/\//i.test(url)) {
            host.openUrl(url);
            return true;
          }
          host.notify("Only http(s) links open: " + url, "error");
          return false;
        }
        default:
          host.notify("Unsupported action: " + String(a.type), "error");
          return false;
      }
    } catch (cause) {
      host.notify(cause instanceof Error ? cause.message : String(cause), "error");
      return false;
    }
  };
}
