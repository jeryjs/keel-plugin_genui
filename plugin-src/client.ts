import { renderBlock, type RenderContext } from "@genui/ui";

export default { renderers: { ui: (code: string, ctx?: RenderContext) => renderBlock(code, ctx) } };
