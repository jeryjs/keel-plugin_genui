// Ported from paseo-plugin-genui client/components/feedback.tsx (Apache-2.0), modified
// Other() is rare, so it loads as its own chunk.
import { useState } from "preact/hooks";
import { useRuntime } from "../host";
import { Icon } from "../icons";
import { optionalText, type Props } from "../values";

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
