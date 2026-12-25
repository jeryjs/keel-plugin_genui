// Ported from paseo-plugin-genui client/components/feedback.tsx (Apache-2.0), modified:
// Preact + DOM instead of react-native, and Keel's composer is the reply queue,
// so a saved comment or edit is queued as one draft line (Queue) rather than
// kept in a plugin-side queue.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { useRuntime } from "../host";
import { Icon } from "../icons";
import { register } from "../render";
import { optionalText, type Props } from "../values";

export type Fields = Readonly<Record<string, string>>;

export function commentText(label: string, comment: string): string | null {
  const trimmed = comment.trim();
  return trimmed === "" ? null : `On ${label}: ${trimmed}`;
}

/** `Edit step 2: title "A" → "B"`, or null when nothing changed. */
export function editText(label: string, before: Fields, after: Fields): string | null {
  const changes = Object.keys(before).flatMap((field) => {
    const was = before[field] ?? "";
    const now = (after[field] ?? was).trim();
    return now === was.trim() ? [] : [`${field} "${was}" → "${now}"`];
  });
  return changes.length === 0 ? null : `Edit ${label}: ${changes.join("; ")}`;
}

interface Note { readonly comment?: string; readonly edits?: Fields }
type Draft = { readonly mode: "comment"; readonly text: string } | { readonly mode: "edit"; readonly edits: Fields };

/**
 * Per-item Comment / Edit controls. `fields` applies the user's saved edits;
 * `controls` renders an item's actions. With neither option on both are no-ops.
 */
export function useItemFeedback(options: { comments: boolean; editable: boolean }) {
  const runtime = useRuntime();
  const [notes, setNotes] = useState<Readonly<Record<number, Note>>>({});
  const [drafts, setDrafts] = useState<Readonly<Record<number, Draft>>>({});
  const on = options.comments || options.editable;
  const setDraft = (index: number, next: Draft | null) =>
    setDrafts((prev) => {
      const rest = { ...prev };
      if (next === null) delete rest[index];
      else rest[index] = next;
      return rest;
    });
  const queue = (line: string | null) => (line === null ? Promise.resolve() : runtime.run([{ kind: "action", type: "queue", text: line }]));
  return {
    enabled: on,
    fields<T extends Fields>(index: number, original: T): T {
      return { ...original, ...(notes[index]?.edits ?? {}) };
    },
    controls(index: number, label: string, original: Fields): ComponentChildren {
      if (!on || runtime.sent.length > 0) return null;
      const note = notes[index] ?? {};
      return (
        <ItemFeedback note={note} draft={drafts[index]} original={original} comments={options.comments} editable={options.editable}
          onDraft={(d) => setDraft(index, d)}
          onSave={(next, line) => { setNotes((prev) => ({ ...prev, [index]: next })); setDraft(index, null); void queue(line); }}
          label={label} />
      );
    },
  };
}

function ItemFeedback(p: {
  note: Note; draft?: Draft; original: Fields; comments: boolean; editable: boolean; label: string;
  onDraft(d: Draft | null): void; onSave(note: Note, line: string | null): void;
}) {
  const { note, draft, original, label } = p;
  if (draft?.mode === "comment") {
    return (
      <Editor fields={{ comment: draft.text }} multiline placeholder="Comment"
        onChange={(f) => p.onDraft({ mode: "comment", text: f.comment ?? "" })}
        onCancel={() => p.onDraft(null)}
        onSave={() => { const c = draft.text.trim(); p.onSave({ ...note, comment: c === "" ? undefined : c }, commentText(label, c)); }} />
    );
  }
  if (draft?.mode === "edit") {
    return (
      <Editor fields={draft.edits} onChange={(edits) => p.onDraft({ mode: "edit", edits })} onCancel={() => p.onDraft(null)}
        onSave={() => p.onSave({ ...note, edits: draft.edits }, editText(label, original, draft.edits))} />
    );
  }
  return (
    <div class="g-col" style={{ gap: "4px" }}>
      {note.comment ? <div class="g-inline g-small"><Icon name="message-square" size={12} /><span>{note.comment}</span></div> : null}
      <div class="g-inline g-small" style={{ gap: "12px" }}>
        {p.comments ? <button type="button" class="g-quiet" onClick={() => p.onDraft({ mode: "comment", text: note.comment ?? "" })}><Icon name="message-square" size={12} />{note.comment ? "Edit comment" : "Comment"}</button> : null}
        {p.editable ? <button type="button" class="g-quiet" onClick={() => p.onDraft({ mode: "edit", edits: { ...original, ...(note.edits ?? {}) } })}><Icon name="edit" size={12} />Edit</button> : null}
      </div>
    </div>
  );
}

function Editor(p: { fields: Fields; multiline?: boolean; placeholder?: string; onChange(f: Fields): void; onSave(): void; onCancel(): void }) {
  const entries = Object.entries(p.fields);
  return (
    <div class="g-col" style={{ gap: "6px" }} onClick={(e) => e.stopPropagation()}>
      {entries.map(([field, value]) => {
        const onInput = (e: Event) => p.onChange({ ...p.fields, [field]: (e.currentTarget as HTMLInputElement).value });
        return p.multiline || field === "detail"
          ? <textarea key={field} class="g-input" rows={2} aria-label={field} placeholder={p.placeholder ?? field} value={value} onInput={onInput} autoFocus={entries.length === 1} />
          : <input key={field} class="g-input" aria-label={field} placeholder={p.placeholder ?? field} value={value} onInput={onInput} autoFocus={entries.length === 1} />;
      })}
      <div class="g-btns">
        <button type="button" class="g-btn v-primary" onClick={p.onSave}>Add to reply</button>
        <button type="button" class="g-btn" onClick={p.onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** "Other…": free-form feedback the agent did not offer a button for. */
export function Other({ props }: { props: Props }) {
  const runtime = useRuntime();
  const label = optionalText(props.label) ?? "Other…";
  const placeholder = optionalText(props.placeholder) ?? "Tell the agent something else";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [queued, setQueued] = useState<string | null>(null);
  if (runtime.sent.length > 0) return null;
  if (!open) {
    return (
      <>
        {queued !== null ? <span class="g-chip g-picked"><Icon name="message-square" size={12} />{queued}</span> : null}
        <button type="button" class="g-btn" onClick={() => setOpen(true)}>{label}</button>
      </>
    );
  }
  const text = draft.trim();
  return (
    <div class="g-col" style={{ gap: "6px", width: "100%" }}>
      <textarea class="g-input" rows={3} autoFocus aria-label={label} placeholder={placeholder} value={draft} onInput={(e) => setDraft((e.currentTarget as HTMLTextAreaElement).value)} />
      <div class="g-btns">
        <button type="button" class="g-btn v-primary" disabled={text === ""} onClick={() => { setOpen(false); setDraft(""); void runtime.answer(text); }}>Send</button>
        <button type="button" class="g-btn" disabled={text === ""} onClick={() => { setOpen(false); setDraft(""); setQueued(text); void runtime.run([{ kind: "action", type: "queue", text }]); }}>Add to reply</button>
        <button type="button" class="g-btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

register({ Other });
