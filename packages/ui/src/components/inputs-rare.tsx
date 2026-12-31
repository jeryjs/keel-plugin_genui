// Rarely used inputs, split from ./inputs into a lazy chunk to keep the first load under budget (spec 10).
// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
import { useState } from "preact/hooks";
import type { Value } from "@genui/lang";
import { Icon } from "../icons";
import { Markdown } from "../markdown";
import { cn, display, finiteNumber, isObject, list, optionalText, text, type Props } from "../values";
import { bound, Field, same, useSet } from "./inputs";

export function ListEditor({ props }: { props: Props }) {
  const [value, set] = useSet(props);
  const items = list(value).map(display);
  const [draft, setDraft] = useState("");
  const add = () => { const t = draft.trim(); if (t) { set([...items, t]); setDraft(""); } };
  return (
    <Field label={optionalText(props.label)}>
      <ul class="g-listrows">
        {items.map((item, i) => (
          <li key={i} class="g-listrow">
            <input class="g-input g-grow" value={item} onInput={(e) => set(items.map((x, j) => (j === i ? (e.currentTarget as HTMLInputElement).value : x)))} />
            <button type="button" class="g-iconbtn" aria-label="Remove" onClick={() => set(items.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button>
          </li>
        ))}
      </ul>
      <div class="g-inline">
        <input class="g-input g-grow" placeholder={optionalText(props.placeholder) ?? "Add item"} value={draft} onInput={(e) => setDraft((e.currentTarget as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" class="g-btn" onClick={add}><Icon name="plus" size={14} />Add</button>
      </div>
    </Field>
  );
}


export function Rating({ props }: { props: Props }) {
  const [value, set] = useSet(props);
  const max = Math.min(10, Math.max(1, Math.round(finiteNumber(props.max) ?? 5)));
  const n = finiteNumber(value) ?? 0;
  return (
    <Field label={optionalText(props.label)}>
      <div class="g-rating" role="radiogroup">
        {Array.from({ length: max }, (_, i) => (
          <button key={i} type="button" role="radio" aria-checked={n === i + 1} aria-label={`${i + 1} of ${max}`} class={cn(i < n && "on")} onClick={() => set(n === i + 1 ? 0 : i + 1)}><Icon name="star" size={18} /></button>
        ))}
      </div>
    </Field>
  );
}

/** Picture/detail options; a list state picks several. */

const CSS_COLOR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\([^;{}]*\)|[a-z]+)$/i;

export function Swatches({ props }: { props: Props }) {
  const [value, set] = useSet(props);
  const pickable = bound(props) !== null;
  const colors = list(props.colors).map((c) => (isObject(c) ? { value: text((c as Record<string, unknown>).value), name: optionalText((c as Record<string, unknown>).name) } : { value: text(c), name: null })).filter((c) => CSS_COLOR.test(c.value.trim()));
  return (
    <Field label={optionalText(props.label)}>
      <div class="g-swatches">
        {colors.map((c, i) => (
          <button key={i} type="button" class="g-swatch" disabled={!pickable} aria-pressed={pickable && same(c.value, value)} title={c.name ?? c.value} onClick={() => set(c.value)}>
            <span style={{ background: c.value }} />
            <span class="g-small">{c.name ?? c.value}</span>
          </button>
        ))}
      </div>
    </Field>
  );
}

interface Column { key: string; label: string; type: "text" | "number" | "boolean" }

export function EditableTable({ props }: { props: Props }) {
  const [value, set] = useSet(props);
  const rows = list(value).filter(isObject) as Readonly<Record<string, Value>>[];
  const columns: Column[] = list(props.columns).map((c) => {
    if (isObject(c)) { const r = c as Record<string, unknown>; const t = r.type; return { key: text(r.key), label: text(r.label ?? r.key), type: t === "number" || t === "boolean" ? t : "text" }; }
    return { key: text(c), label: text(c), type: "text" };
  });
  const update = (i: number, key: string, v: Value) => set(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <Field label={optionalText(props.label)}>
      <div class="g-tablewrap">
        <table class="g-table">
          <thead><tr>{columns.map((c) => <th key={c.key}><Markdown text={c.label} inline /></th>)}<th aria-label="Actions" /></tr></thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {columns.map((c) => (
                  <td key={c.key}>
                    {c.type === "boolean" ? (
                      <input type="checkbox" checked={row[c.key] === true} onChange={() => update(i, c.key, row[c.key] !== true)} />
                    ) : (
                      <input class="g-cellinput" type={c.type === "number" ? "number" : "text"} value={display(row[c.key] ?? "")} onInput={(e) => { const raw = (e.currentTarget as HTMLInputElement).value; update(i, c.key, c.type === "number" ? (raw === "" ? null : Number(raw)) : raw); }} />
                    )}
                  </td>
                ))}
                <td><button type="button" class="g-iconbtn" aria-label="Remove row" onClick={() => set(rows.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" class="g-btn" style={{ alignSelf: "flex-start" }} onClick={() => set([...rows, Object.fromEntries(columns.map((c) => [c.key, c.type === "boolean" ? false : c.type === "number" ? null : ""]))])}><Icon name="plus" size={14} />Add row</button>
    </Field>
  );
}

/** Rating, Swatches and EditableTable cells: ships with this lazy chunk, not the eager theme. */
export const CSS = ".g-rating{display:inline-flex;gap:2px}.g-rating button{border:0;background:none;padding:2px;cursor:pointer;color:var(--g-border)}\n.g-rating button.on{color:#e3a008}.g-rating button.on svg{fill:currentColor}\n.g-swatches{display:flex;flex-wrap:wrap;gap:10px}\n.g-swatch{display:flex;flex-direction:column;align-items:center;gap:4px;border:0;background:none;padding:2px;cursor:pointer;max-width:6rem}\n.g-swatch:disabled{cursor:default}.g-swatch>span:first-child{width:40px;height:40px;border-radius:8px;border:1px solid var(--g-border)}\n.g-swatch[aria-pressed=true]>span:first-child{outline:2px solid var(--g-accent);outline-offset:2px}\n.g-swatch .g-small{overflow-wrap:anywhere;text-align:center;color:var(--g-dim)}\n.g-cellinput{width:100%;min-width:4rem;border:1px solid transparent;border-radius:4px;background:none;padding:3px 6px}\n.g-cellinput:hover{border-color:var(--g-border)}";
