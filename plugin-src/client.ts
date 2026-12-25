import { renderBlock } from "@genui/ui";

export default { renderers: { ui: (code: string) => renderBlock(code) } };
