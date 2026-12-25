// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
import type { ComponentChildren } from "preact";
import { useContext, useId, useState } from "preact/hooks";
import type { Value } from "@genui/lang";
import { NodeKeyContext, useHost, useRuntime } from "../host";
import { Icon } from "../icons";
import { RenderNodes, register } from "../render";
import { actions, cn, display, finiteNumber, isBinding, isNode, isObject, isScalar, list, nodes, optionalText, text, type Props } from "../values";
import { useItemFeedback } from "./feedback";

/** The bound $state: its name and current value; null when unbound. */
function bound(props: Props, param = "value"): { name: string; value: Value } | null {
  const b = props[param];
  return isBinding(b) ? { name: b.name, value: b.value } : null;
}

/** [value, set, latest]: `latest()` reads the store, so updates that build on the previous value never use a stale render. */
function useSet(props: Props, param = "value"): [Value | undefined, (value: Value) => void, () => Value | undefined] {
  const runtime = useRuntime();
  const b = bound(props, param);
  return [
    b?.value,
    (value) => { if (b !== null) runtime.setValue(b.name, value); },
    () => (b === null ? undefined : (runtime.getValue(b.name) ?? b.value)),
  ];
}

function Field({ label, id, children }: { label: string | null; id?: string; children: ComponentChildren }) {
  return (
    <div class="g-field">
      {label ? <label class="g-label" for={id}>{label}</label> : null}
      {children}
    </div>
  );
}

interface Option { value: Value; label: string; detail: string | null; image: string | null; icon: string | null }

function options(value: Value | undefined): Option[] {
  return list(value).map((o) => {
    if (isObject(o) && !isNode(o)) {
      const r = o as Readonly<Record<string, unknown>>;
      const v = (r.value ?? r.title ?? r.label ?? null) as Value;
      return { value: v, label: text(r.title ?? r.label ?? r.value), detail: optionalText(r.detail), image: optionalText(r.image), icon: optionalText(r.icon) };
    }
    return { value: o, label: display(o), detail: null, image: null, icon: null };
  });
}

const same = (a: unknown, b: unknown) => a === b || (isScalar(a) && isScalar(b) && String(a) === String(b));

export function Slider({ props }: { props: Props }) {
  const id = useId();
  const [value, set] = useSet(props);
  const min = finiteNumber(props.min) ?? 0;
  const max = finiteNumber(props.max) ?? 100;
  const step = finiteNumber(props.step) ?? 1;
  const n = finiteNumber(value) ?? min;
  return (
    <Field label={optionalText(props.label)} id={id}>
      <div class="g-inline">
        <input id={id} class="g-range" type="range" min={min} max={max} step={step} value={n} onInput={(e) => set(Number((e.currentTarget as HTMLInputElement).value))} />
        <span class="g-readout">{n}</span>
      </div>
    </Field>
  );
}

export function Stepper({ props }: { props: Props }) {
  const [value, set] = useSet(props);
  const min = finiteNumber(props.min);
  const max = finiteNumber(props.max);
  const step = finiteNumber(props.step) ?? 1;
  const n = finiteNumber(value) ?? 0;
  const clamp = (x: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Math.round(x * 1e9) / 1e9));
  return (
    <Field label={optionalText(props.label)}>
      <div class="g-stepper">
        <button type="button" aria-label="Decrease" disabled={min !== null && n <= min} onClick={() => set(clamp(n - step))}><Icon name="minus" size={14} /></button>
        <span class="g-readout">{n}</span>
        <button type="button" aria-label="Increase" disabled={max !== null && n >= max} onClick={() => set(clamp(n + step))}><Icon name="plus" size={14} /></button>
      </div>
    </Field>
  );
}

export function Toggle({ props }: { props: Props }) {
  const [value, set] = useSet(props);
  const on = value === true;
  return (
    <label class="g-toggle">
      <input type="checkbox" role="switch" checked={on} onChange={() => set(!on)} />
      <span class="g-switch" aria-hidden="true" />
      {text(props.label)}
    </label>
  );
}

export function Choice({ props }: { props: Props }) {
  const [value, set] = useSet(props);
  return (
    <Field label={optionalText(props.label)}>
      <div class="g-seg" role="radiogroup">
        {options(props.options).map((o, i) => (
          <button key={i} type="button" role="radio" aria-checked={same(o.value, value)} onClick={() => set(o.value)}>{o.label}</button>
        ))}
      </div>
    </Field>
  );
}

export function Radio({ props }: { props: Props }) {
  const name = useId();
  const [value, set] = useSet(props);
  return (
    <Field label={optionalText(props.label)}>
      <div class="g-col" style={{ gap: "6px" }} role="radiogroup">
        {options(props.options).map((o, i) => (
          <label key={i} class="g-check">
            <input type="radio" name={name} checked={same(o.value, value)} onChange={() => set(o.value)} />
            <span>{o.label}{o.detail ? <span class="g-small g-dim" style={{ display: "block" }}>{o.detail}</span> : null}</span>
          </label>
        ))}
      </div>
    </Field>
  );
}

export function Select({ props }: { props: Props }) {
  const id = useId();
  const [value, set] = useSet(props);
  const opts = options(props.options);
  const index = opts.findIndex((o) => same(o.value, value));
  return (
    <Field label={optionalText(props.label)} id={id}>
      <select id={id} class="g-input" value={index < 0 ? "" : String(index)} onChange={(e) => { const o = opts[Number((e.currentTarget as HTMLSelectElement).value)]; if (o) set(o.value); }}>
        {index < 0 ? <option value="" disabled>Choose…</option> : null}
        {opts.map((o, i) => <option key={i} value={String(i)}>{o.label}</option>)}
      </select>
    </Field>
  );
}

function toggleIn(current: readonly Value[], v: Value): Value[] {
  return current.some((x) => same(x, v)) ? current.filter((x) => !same(x, v)) : [...current, v];
}

export function Checklist({ props }: { props: Props }) {
  const [value, set, latest] = useSet(props);
  const current = list(value);
  return (
    <Field label={optionalText(props.label)}>
      <div class="g-col" style={{ gap: "6px" }}>
        {options(props.options).map((o, i) => (
          <label key={i} class="g-check">
            <input type="checkbox" checked={current.some((x) => same(x, o.value))} onChange={() => set(toggleIn(list(latest()), o.value))} />
            <span>{o.label}{o.detail ? <span class="g-small g-dim" style={{ display: "block" }}>{o.detail}</span> : null}</span>
          </label>
        ))}
      </div>
    </Field>
  );
}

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

function TextField({ props, multiline, type = "text" }: { props: Props; multiline?: boolean; type?: string }) {
  const id = useId();
  const [value, set] = useSet(props);
  const v = display(value ?? "");
  const onInput = (e: Event) => set((e.currentTarget as HTMLInputElement).value);
  const placeholder = optionalText(props.placeholder) ?? undefined;
  return (
    <Field label={optionalText(props.label)} id={id}>
      {multiline ? <textarea id={id} class="g-input" rows={3} placeholder={placeholder} value={v} onInput={onInput} /> : <input id={id} class="g-input" type={type} placeholder={placeholder} value={v} onInput={onInput} />}
    </Field>
  );
}

export const Input = ({ props }: { props: Props }) => <TextField props={props} />;
export const TextArea = ({ props }: { props: Props }) => <TextField props={props} multiline />;
export const DateInput = ({ props }: { props: Props }) => <TextField props={props} type="date" />;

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
export function OptionCards({ props }: { props: Props }) {
  const host = useHost();
  const [value, set, latest] = useSet(props);
  const fb = useItemFeedback({ comments: props.comments === true, editable: false });
  const multi = Array.isArray(value);
  return (
    <Field label={optionalText(props.label)}>
      <div class="g-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(9rem,100%),1fr))" }}>
        {options(props.options).map((o, i) => {
          const picked = multi ? list(value).some((x) => same(x, o.value)) : same(o.value, value);
          const img = o.image === null ? null : host.imageUrl(o.image);
          return (
            <div key={i} class="g-col" style={{ gap: "4px" }}>
              <button type="button" class="g-optcard" aria-pressed={picked} onClick={() => set(multi ? toggleIn(list(latest()), o.value) : o.value)}>
                {img ? <img src={img} alt="" loading="lazy" /> : null}
                {o.icon ? <Icon name={o.icon} size={18} /> : null}
                <strong>{o.label}</strong>
                {o.detail ? <span class="g-small g-dim">{o.detail}</span> : null}
              </button>
              {fb.controls(i, `option "${o.label}"`, {})}
            </div>
          );
        })}
      </div>
    </Field>
  );
}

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
          <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}<th aria-label="Actions" /></tr></thead>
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

/** With actions it runs them; without, it is a choice whose label is the answer. */
export function Button({ props }: { props: Props }) {
  const host = useHost();
  const runtime = useRuntime();
  const run = actions(props.action);
  const variant = optionalText(props.variant) ?? "secondary";
  const icon = optionalText(props.icon);
  const label = text(props.label);
  const [busy, setBusy] = useState(false);
  // A choice (no actions) folds once its block answered: the picked one stays, marked; the rest go.
  if (run.length === 0 && runtime.sent.length > 0) {
    return runtime.sent.includes(label) ? <span class="g-chip g-picked" aria-label={"Answered: " + label}><Icon name="check" size={12} />{label}</span> : null;
  }
  return (
    <button type="button" class={cn("g-btn", "v-" + variant)} disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        if (run.length > 0) await runtime.run(run);
        else await runtime.answer(label);
      } catch (cause) {
        host.notify(cause instanceof Error ? cause.message : String(cause), "error");
      } finally {
        setBusy(false);
      }
    }}>
      {icon ? <Icon name={icon} size={14} /> : null}
      {label}
    </button>
  );
}

/** Label: value for every labeled input under `children`, using live state. */
export function formAnswer(children: readonly Value[]): string {
  const lines: string[] = [];
  const walk = (value: Value) => {
    if (!isNode(value)) return;
    const p = value.props;
    const b = p.value;
    if (isBinding(b)) {
      const label = text(p.label) || b.name;
      const v = Array.isArray(b.value) ? b.value.map(display).join(", ") : display(b.value);
      lines.push(`${label}: ${v === "" ? "—" : v}`);
    }
    for (const child of Object.values(p)) {
      if (isNode(child)) walk(child);
      else if (Array.isArray(child)) child.forEach(walk);
    }
  };
  children.forEach(walk);
  return lines.join("\n");
}

/** One labeled field per question; submitting sends the answers as the user's message. */
export function Form({ props }: { props: Props }) {
  const runtime = useRuntime();
  const key = useContext(NodeKeyContext);
  const children = nodes(props.children);
  const [sent, setSent] = useState(false);
  return (
    <form class="g-col" data-question={key} onSubmit={async (e) => {
      e.preventDefault();
      await runtime.answer(formAnswer(children));
      setSent(true);
    }}>
      <RenderNodes nodes={children} />
      <div class="g-btns"><button type="submit" class="g-btn v-primary">{sent ? "Sent" : optionalText(props.submit) ?? "Submit"}</button></div>
    </form>
  );
}

export function FollowUps({ props }: { props: Props }) {
  const runtime = useRuntime();
  const answered = runtime.sent.length > 0;
  return (
    <div class="g-chips">
      {list(props.prompts).map((p, i) => {
        const t = isObject(p) ? text((p as Record<string, unknown>).text ?? (p as Record<string, unknown>).label) : display(p);
        if (answered) return runtime.sent.includes(t) ? <span key={i} class="g-chip g-picked"><Icon name="check" size={12} />{t}</span> : null;
        return <button key={i} type="button" class="g-chip" onClick={() => void runtime.answer(t)}><Icon name="arrow-right" size={12} />{t}</button>;
      })}
    </div>
  );
}

register({ Slider, Stepper, Toggle, Choice, Radio, Select, Checklist, ListEditor, Input, TextArea, DateInput, Rating, OptionCards, Swatches, EditableTable, Button, Form, FollowUps });
