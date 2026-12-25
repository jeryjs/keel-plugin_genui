import { renderApp, renderBlock, type RenderContext } from "@genui/ui";
import { keelAdapter } from "./host";

export default { renderers: {
  ui: (code: string, ctx?: RenderContext) => renderBlock(code, ctx, keelAdapter(ctx)),
  app: (code: string, ctx?: RenderContext) => renderApp(code, keelAdapter(ctx)),
}  };
