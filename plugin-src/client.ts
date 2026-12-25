import { renderApp, renderBlock, type RenderContext } from "@genui/ui";
import { keelAdapter, listenForCompose } from "./host";

listenForCompose("genui");

interface PageContext {
  readonly page?: string;
  send(payload: unknown): void;
  onData(handler: (payload: unknown) => void): () => void;
}

export default {
  renderers: {
    ui: (code: string, ctx?: RenderContext) => renderBlock(code, ctx, keelAdapter(ctx)),
    app: (code: string, ctx?: RenderContext) => renderApp(code, keelAdapter(ctx)),
  },
  /** The Plugin page (gallery + playground): a lazy chunk, outside the renderers' first load. */
  mount(el: HTMLElement, ctx: PageContext) {
    let dispose: (() => void) | undefined;
    let gone = false;
    import("./page").then((page) => gone || (dispose = page.mountPage(el, ctx)), (e: unknown) => (el.textContent = String(e)));
    return () => {
      gone = true;
      dispose?.();
    };
  },
};
