// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
import { useContext, useId, useState } from "preact/hooks";
import type { UiNode } from "@genui/lang";
import { CardDepthContext } from "../host";
import { Icon } from "../icons";
import { Markdown } from "../markdown";
import { RenderNode, RenderNodes, register } from "../render";
import { cn, finiteNumber, list, nodes, optionalText, text, type Props } from "../values";

/** The outermost Card is the UI's frame; a Card inside it is a flat tile. */
export function Card({ props }: { props: Props }) {
  const depth = useContext(CardDepthContext);
  const title = optionalText(props.title);
  const heading = title ? <h3 class="g-title"><Markdown text={title} inline /></h3> : null;
  const children = <RenderNodes nodes={nodes(props.children)} />;
  return (
    <CardDepthContext.Provider value={depth + 1}>
      {depth > 0 ? (
        <section class="g-tile">{heading}{children}</section>
      ) : (
        <section class="g-card"><div class="g-col">{heading}{children}</div></section>
      )}
    </CardDepthContext.Provider>
  );
}

const INTRINSIC = new Set(["Button", "Badge", "File", "Icon", "Toggle"]);

export function Row({ props }: { props: Props }) {
  const children = nodes(props.children);
  if (children.length > 1 && children.every((child) => child.type === "Metric")) {
    return <div class="g-stats">{children.map((child) => <div key={child.key}><RenderNode node={child} /></div>)}</div>;
  }
  if (children.length > 0 && children.every((child) => child.type === "Button")) return <RenderNodes nodes={children} />;
  return (
    <div class="g-row">
      {children.map((child) => (
        <div key={child.key} class={cn("g-cell", INTRINSIC.has(child.type) && "g-intrinsic")}><RenderNode node={child} /></div>
      ))}
    </div>
  );
}

export function Stack({ props }: { props: Props }) {
  return <div class="g-col"><RenderNodes nodes={nodes(props.children)} /></div>;
}

export function Grid({ props }: { props: Props }) {
  const children = nodes(props.children);
  const requested = finiteNumber(props.columns);
  const columns = requested === null ? null : Math.min(6, Math.max(1, Math.round(requested)));
  if (children.length === 0) return null;
  const template =
    columns === null
      ? "repeat(auto-fit,minmax(min(10rem,100%),1fr))"
      : `repeat(auto-fill,minmax(max(min(8rem,100%),calc((100% - ${columns - 1} * 12px) / ${columns})),1fr))`;
  return (
    <div class="g-grid" style={{ gridTemplateColumns: template }}>
      {children.map((child) => <div key={child.key}><RenderNode node={child} /></div>)}
    </div>
  );
}

/** Closed unless `open`; a re-evaluated `open` wins over the last click; the body mounts on first open. */
export function Details({ props }: { props: Props }) {
  const id = useId();
  const requested = props.open === true;
  const [open, setOpen] = useState(requested);
  const [last, setLast] = useState(requested);
  if (requested !== last) {
    setLast(requested);
    setOpen(requested);
  }
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  return (
    <div class="g-details" data-open={open ? "" : undefined}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Icon name="chevron-right" size={14} />
        <span class="g-grow">{text(props.title)}</span>
      </button>
      <div id={id} class="g-col" hidden={!open}>{mounted ? <RenderNodes nodes={nodes(props.children)} /> : null}</div>
    </div>
  );
}

export function Divider() {
  return <hr class="g-hr" />;
}

/** Every panel stays mounted (inactive ones hidden) so switching keeps their state. */
export function Tabs({ props }: { props: Props }) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const panels = nodes(props.children);
  const labels = list(props.labels).map(text);
  const count = Math.max(labels.length, panels.length);
  const active = Math.max(0, Math.min(selected, count - 1));
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0 || count === 0) return;
    event.preventDefault();
    setSelected((active + step + count) % count);
  };
  return (
    <div class="g-col">
      <div class="g-tabs" role="tablist" onKeyDown={onKeyDown}>
        {Array.from({ length: count }, (_, index) => (
          <button key={index} type="button" role="tab" class="g-tab" id={`${id}-t${index}`} aria-selected={index === active} aria-controls={`${id}-p${index}`} tabIndex={index === active ? 0 : -1} onClick={() => setSelected(index)}>
            {labels[index] ? <Markdown text={labels[index]!} inline /> : `Tab ${index + 1}`}
          </button>
        ))}
      </div>
      {Array.from({ length: count }, (_, index) => {
        const panel: UiNode | undefined = panels[index];
        return (
          <div key={index} role="tabpanel" id={`${id}-p${index}`} aria-labelledby={`${id}-t${index}`} hidden={index !== active} class="g-col">
            {panel === undefined ? null : <RenderNode node={panel} />}
          </div>
        );
      })}
    </div>
  );
}

export function Carousel({ props }: { props: Props }) {
  const children = nodes(props.children);
  return (
    <CardDepthContext.Provider value={Math.max(1, useContext(CardDepthContext))}>
      <div class="g-carousel">{children.map((child) => <div key={child.key}><RenderNode node={child} /></div>)}</div>
    </CardDepthContext.Provider>
  );
}

register({ Card, Row, Stack, Grid, Details, Divider, Tabs, Carousel });
