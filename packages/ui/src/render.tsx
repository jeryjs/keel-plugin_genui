// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// Maps evaluated UiNodes onto renderers. A type without a renderer (tier B/C,
// later phases) shows a quiet line instead of breaking the block.
import { Component, type ComponentChildren, type ComponentType } from "preact";
import { useContext } from "preact/hooks";
import type { UiNode } from "@genui/lang";
import { NodeKeyContext } from "./host";
import { text, type Props } from "./values";

export type Renderer = ComponentType<{ props: Props }>;

const RENDERERS = new Map<string, Renderer>();

/** Registers renderers; component modules call this at import. */
export function register(entries: Record<string, Renderer>): void {
  for (const [name, renderer] of Object.entries(entries)) RENDERERS.set(name, renderer);
}

export function registered(): string[] {
  return [...RENDERERS.keys()];
}

export function ErrorLine({ message }: { message: string }) {
  return <p class="g-err" title={message}>{message}</p>;
}

export function RenderNode({ node }: { node: UiNode }) {
  useContext(NodeKeyContext);
  if (node.type === "Error") return <ErrorLine message={text(node.props.message)} />;
  if (node.type === "Loading") return <div class="g-pending" role="status" />;
  const Renderer = RENDERERS.get(node.type);
  if (Renderer === undefined) return <p class="g-dim g-small">{node.type} is not available yet</p>;
  return (
    <NodeKeyContext.Provider value={node.key}>
      <Renderer props={node.props} />
    </NodeKeyContext.Provider>
  );
}

/** Siblings in order; a run of consecutive Buttons renders as one wrapping row. */
export function RenderNodes({ nodes, isolate = false }: { nodes: readonly UiNode[]; isolate?: boolean }) {
  const seen = new Set<string>();
  const out: ComponentChildren[] = [];
  let run: ComponentChildren[] | null = null;
  nodes.forEach((node, index) => {
    const key = seen.has(node.key) ? node.key + "@" + index : node.key;
    seen.add(node.key);
    const element = isolate ? (
      <NodeBoundary key={key} node={node}><RenderNode node={node} /></NodeBoundary>
    ) : (
      <RenderNode key={key} node={node} />
    );
    if (node.type !== "Button") {
      run = null;
      out.push(element);
    } else if (run === null) {
      const buttons: ComponentChildren[] = [element];
      run = buttons;
      out.push(<div key={"buttons:" + key} class="g-btns">{buttons}</div>);
    } else {
      run.push(element);
    }
  });
  return <>{out}</>;
}

interface BoundaryProps {
  node: UiNode;
  children: ComponentChildren;
}

/** A renderer crash shows an Error line for that root only; the next evaluation retries. */
export class NodeBoundary extends Component<BoundaryProps, { error: string | null }> {
  override state = { error: null as string | null };

  static getDerivedStateFromError(cause: unknown): { error: string } {
    return { error: cause instanceof Error ? cause.message : String(cause) };
  }

  override componentDidUpdate(previous: BoundaryProps): void {
    if (this.state.error !== null && previous.node !== this.props.node) this.setState({ error: null });
  }

  override render() {
    return this.state.error === null ? this.props.children : <ErrorLine message={this.state.error} />;
  }
}
