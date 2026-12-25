// Ported from ComicBit/bb-plugin-genui ui/components/widgets.tsx and explain.tsx (Apache-2.0), modified:
// Preact + g-* classes instead of React + Tailwind. Self-contained widgets: each keeps its own
// state; nothing binds to $state. Loaded as a lazy chunk; its CSS ships with it.
import { useEffect, useRef, useState } from "preact/hooks";
import type { JSX } from "preact";
import { Markdown } from "../../markdown";
import { ErrorLine } from "../../render";
import { finiteNumber, list, optionalText, type Props } from "../../values";
import { Code } from "../code";
import { parseSteps, type WalkthroughStep } from "./walkthrough-logic";
import { countdownSeconds, elapsedMs, formatClock, parseCards, parseQuestions, pauseClock, quizScore, reconcileOrder, remainingMs, shuffleOrder, startClock, STOPPED, type Clock } from "./widget-logic";

const CSS = `
.w-col{display:flex;flex-direction:column;gap:12px;min-width:0}
.w-cap{font-size:12px;line-height:20px;color:var(--g-dim);font-variant-numeric:tabular-nums}
.w-clock{font-size:36px;font-weight:600;line-height:40px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.w-track{height:4px;border-radius:999px;background:var(--g-elev2);overflow:hidden}
.w-track>div{height:100%;transform-origin:left;background:var(--g-accent);transition:transform .2s linear}
.w-done .w-track>div,.w-done .w-clock{color:var(--g-good);background:var(--g-good)}.w-done .w-clock{background:none}
.w-opt{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;border:1px solid var(--g-border);border-radius:8px;background:var(--g-bg);padding:8px 12px;cursor:pointer;font-size:14px}
.w-opt:hover:not([aria-disabled=true]){background:var(--g-elev)}.w-opt[aria-disabled=true]{cursor:default;color:var(--g-dim)}
.w-opt.ok{border-color:color-mix(in srgb,var(--g-good) 40%,transparent);background:color-mix(in srgb,var(--g-good) 10%,transparent);color:var(--g-text)}
.w-opt.no{border-color:color-mix(in srgb,var(--g-bad) 35%,transparent);background:color-mix(in srgb,var(--g-bad) 8%,transparent);color:var(--g-text)}
.w-dots{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0;padding:0}.w-dots>li{width:8px;height:8px;border-radius:50%}
.w-flip{perspective:1400px}.w-card{display:grid;cursor:pointer;border-radius:12px;transform-style:preserve-3d;transition:transform .5s cubic-bezier(.16,1,.3,1)}
.w-card[aria-pressed=true]{transform:rotateY(180deg)}
.w-face{grid-area:1/1;display:flex;align-items:center;justify-content:center;min-height:9rem;padding:24px 20px;text-align:center;border-radius:12px;border:1px solid var(--g-border);background:var(--g-bg);backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow-wrap:anywhere}
.w-back{transform:rotateY(180deg)}.w-front{font-size:15px;font-weight:500}
.w-segs{display:flex;gap:4px}.w-segs>span{height:4px;flex:1;border-radius:999px;background:var(--g-elev2)}.w-segs>span.on{background:var(--g-accent)}
.w-head{display:flex;justify-content:space-between;align-items:center;gap:12px}
.w-title{margin:0;font-size:15px;font-weight:500}
.w-all{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:20px}.w-all>li{display:grid;grid-template-columns:20px minmax(0,1fr);gap:0 12px}
@media (prefers-reduced-motion:reduce){.w-card[aria-pressed=true]{transform:none}.w-back{transform:none}.w-card[aria-pressed=true] .w-front,.w-card:not([aria-pressed=true]) .w-back{opacity:0}}
`;
const Style = () => <style>{CSS}</style>;

const TICK_MS = 200;

export function Timer({ props }: { props: Props }) {
  const [clock, setClock] = useState<Clock>(STOPPED);
  const [now, setNow] = useState(() => Date.now());
  const label = optionalText(props.label);
  const seconds = finiteNumber(props.seconds);
  const countdown = props.seconds !== undefined && props.seconds !== null;
  const totalMs = seconds === null ? 0 : seconds * 1000;
  const running = clock.startedAt !== null;
  useEffect(() => {
    if (clock.startedAt === null) return;
    // Every tick re-reads the wall clock, so throttled background intervals only delay the repaint.
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (countdown && elapsedMs(clock, time) >= totalMs) setClock({ banked: totalMs, startedAt: null });
    };
    const interval = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [clock, countdown, totalMs]);
  if (countdown && (seconds === null || seconds <= 0)) return <ErrorLine message="Timer needs a positive number of seconds" />;
  const elapsed = elapsedMs(clock, now);
  const remaining = remainingMs(clock, totalMs, now);
  const done = countdown && remaining === 0;
  const readout = countdown ? formatClock(countdownSeconds(remaining), totalMs >= 3_600_000) : formatClock(elapsed / 1000);
  const name = label ?? (countdown ? "Countdown" : "Stopwatch");
  const toggle = () => {
    const time = Date.now();
    setNow(time);
    setClock(running ? pauseClock(clock, time) : startClock(clock, time));
  };
  return (
    <div role="group" aria-label={name} class={"w-col" + (done ? " w-done" : "")}>
      <Style />
      <div>
        {label === null ? null : <div class="w-cap">{label}</div>}
        <div role="timer" class="w-clock">{done ? "Done" : readout}</div>
      </div>
      {countdown ? <div class="w-track" aria-hidden><div style={{ transform: `scaleX(${Math.min(1, elapsed / totalMs)})` }} /></div> : null}
      <div class="g-btns">
        {done ? null : <button type="button" class="g-btn v-primary" onClick={toggle}>{running ? "Pause" : elapsed > 0 ? "Resume" : "Start"}</button>}
        <button type="button" class="g-btn" disabled={!running && elapsed === 0} onClick={() => { setNow(Date.now()); setClock(STOPPED); }}>Reset</button>
      </div>
    </div>
  );
}

function Skipped({ count, noun }: { count: number; noun: string }) {
  return count === 0 ? null : <p class="w-cap" style={{ margin: 0 }}>Skipped {count} invalid {noun}{count === 1 ? "" : "s"}</p>;
}

export function Quiz({ props }: { props: Props }) {
  const { questions, skipped } = parseQuestions(props.questions);
  const [position, setPosition] = useState(0);
  const [picks, setPicks] = useState<readonly (number | null)[]>([]);
  const count = questions.length;
  const at = Math.min(position, count);
  if (count === 0) return <p class="g-dim g-small">{skipped === 0 ? "No questions" : "No valid questions to show"}</p>;
  const go = (next: number) => setPosition(Math.max(0, Math.min(count, next)));
  if (at === count) {
    const score = quizScore(questions, picks);
    return (
      <div class="w-col">
        <Style />
        <div><div class="w-cap">Score</div><p aria-live="polite" class="w-title" style={{ fontSize: "20px" }}>{score} of {count} correct</p></div>
        <ol class="w-dots" aria-label="Results">
          {questions.map((q, i) => <li key={i} aria-label={`Question ${i + 1}: ${picks[i] === q.answer ? "correct" : "incorrect"}`} style={{ background: picks[i] === q.answer ? "var(--g-good)" : "var(--g-bad)" }} />)}
        </ol>
        <div class="g-btns">
          <button type="button" class="g-btn" onClick={() => go(count - 1)}>Back</button>
          <button type="button" class="g-btn v-primary" onClick={() => { setPicks([]); go(0); }}>Retry</button>
        </div>
        <Skipped count={skipped} noun="question" />
      </div>
    );
  }
  const question = questions[at]!;
  const pick = picks[at] ?? null;
  return (
    <div key={at} role="group" aria-label={`Question ${at + 1} of ${count}`} class="w-col">
      <Style />
      <span class="w-cap">{at + 1} of {count}</span>
      <Markdown text={question.q} class="w-front" />
      <div role="radiogroup" aria-label="Options" class="w-col" style={{ gap: "6px" }}>
        {question.options.map((option, index) => {
          const locked = pick !== null;
          const cls = locked && index === question.answer ? " ok" : locked && index === pick ? " no" : "";
          return (
            <button key={index} type="button" role="radio" aria-checked={index === pick} aria-disabled={locked} class={"w-opt" + cls}
              onClick={() => { if (!locked) setPicks((prev) => { const next = [...prev]; next[at] = index; return next; }); }}>
              <Markdown text={option} />
            </button>
          );
        })}
      </div>
      {pick === null ? null : (
        <div aria-live="polite">
          <strong class={pick === question.answer ? "t-good" : "t-bad"}>{pick === question.answer ? "Correct" : "Incorrect"}</strong>
          {question.why === null ? null : <Markdown text={question.why} class="g-dim" />}
        </div>
      )}
      <div class="g-btns">
        <button type="button" class="g-btn" disabled={at === 0} onClick={() => go(at - 1)}>Back</button>
        <button type="button" class="g-btn v-primary" disabled={pick === null} onClick={() => go(at + 1)}>{at === count - 1 ? "See score" : "Next"}</button>
      </div>
      <Skipped count={skipped} noun="question" />
    </div>
  );
}

export function Flashcards({ props }: { props: Props }) {
  const cards = parseCards(props.cards);
  const [order, setOrder] = useState<readonly number[]>([]);
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [deal, setDeal] = useState(0);
  if (cards.length === 0) return <p class="g-dim g-small">No cards</p>;
  // Cards may still be streaming in: the order follows the list as it grows.
  const sequence = reconcileOrder(order, cards.length);
  const at = Math.min(position, cards.length - 1);
  const index = sequence[at]!;
  const card = cards[index]!;
  const go = (next: number) => {
    if (next < 0 || next >= cards.length || next === at) return;
    setPosition(next);
    setFlipped(false);
  };
  const onKey = (event: JSX.TargetedKeyboardEvent<HTMLElement>) => {
    if (event.key === "ArrowLeft") go(at - 1);
    else if (event.key === "ArrowRight") go(at + 1);
    else return;
    event.preventDefault();
  };
  return (
    <div role="group" aria-label="Flashcards" class="w-col" onKeyDown={onKey}>
      <Style />
      <div class="w-flip" key={`${deal}:${index}`}>
        <div role="button" tabIndex={0} aria-roledescription="flashcard" aria-pressed={flipped} class="w-card"
          onClick={() => setFlipped((f) => !f)}
          onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === " " || e.key === "Enter")) { e.preventDefault(); setFlipped((f) => !f); } }}>
          <div class="w-face w-front" aria-hidden={flipped}><Markdown text={card.front} /></div>
          <div class="w-face w-back" aria-hidden={!flipped}><Markdown text={card.back} /></div>
        </div>
      </div>
      <div class="w-head">
        <button type="button" class="g-btn" disabled={cards.length < 2} onClick={() => { setOrder(shuffleOrder(sequence)); setDeal((d) => d + 1); setPosition(0); setFlipped(false); }}>Shuffle</button>
        <span class="w-cap" aria-live="polite" style={{ marginLeft: "auto" }}>{at + 1} / {cards.length}</span>
        <button type="button" class="g-btn" disabled={at === 0} onClick={() => go(at - 1)}>Previous</button>
        <button type="button" class="g-btn" disabled={at === cards.length - 1} onClick={() => go(at + 1)}>Next</button>
      </div>
    </div>
  );
}

function StepBody({ step }: { step: WalkthroughStep }) {
  return (
    <>
      {step.body === "" ? null : <Markdown text={step.body} />}
      {step.code === null ? null : <Code props={{ code: step.code, language: step.language }} />}
    </>
  );
}

/** Past this many steps the progress is one bar instead of a segment per step. */
const MAX_SEGMENTS = 12;

export function Walkthrough({ props }: { props: Props }) {
  const { steps } = parseSteps(props.steps);
  const [position, setPosition] = useState(0);
  const [all, setAll] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  if (steps.length === 0) return list(props.steps).length === 0 ? null : <ErrorLine message="Walkthrough steps need a title, body or code" />;
  const count = steps.length;
  const at = Math.min(position, count - 1);
  const go = (next: number) => setPosition(Math.max(0, Math.min(count - 1, next)));
  const onKey = (event: JSX.TargetedKeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (all || (target !== event.currentTarget && target.tagName !== "BUTTON")) return;
    if (event.key === "ArrowLeft") go(at - 1);
    else if (event.key === "ArrowRight") go(at + 1);
    else return;
    event.preventDefault();
  };
  const step = steps[at]!;
  return (
    <div ref={root} role="group" aria-roledescription="walkthrough" aria-label={`Walkthrough, ${count} steps`} tabIndex={-1} class="w-col" onKeyDown={onKey}>
      <Style />
      <div class="w-head">
        <span class="w-cap" aria-live="polite">{all ? `${count} steps` : `Step ${at + 1} of ${count}`}</span>
        {count > 1 ? <button type="button" class="g-quiet" aria-pressed={all} onClick={() => setAll((v) => !v)}>{all ? "One at a time" : "Show all"}</button> : null}
      </div>
      {all || count === 1 ? null : count > MAX_SEGMENTS ? (
        <div class="w-track" aria-hidden><div style={{ transform: `scaleX(${(at + 1) / count})` }} /></div>
      ) : (
        <div class="w-segs" aria-hidden>{steps.map((_, i) => <span key={i} class={i <= at ? "on" : ""} />)}</div>
      )}
      {all ? (
        <ol class="w-all">
          {steps.map((s, i) => (
            <li key={i}>
              <span class="g-stepmark" style={{ background: "var(--g-accent-soft)", color: "var(--g-accent)" }}>{i + 1}</span>
              <div class="w-col" style={{ gap: "8px" }}>{s.title === "" ? null : <strong>{s.title}</strong>}<StepBody step={s} /></div>
            </li>
          ))}
        </ol>
      ) : (
        <div key={at} class="w-col">{step.title === "" ? null : <h4 class="w-title">{step.title}</h4>}<StepBody step={step} /></div>
      )}
      {all || count === 1 ? null : (
        <div class="g-btns">
          <button type="button" class="g-btn" disabled={at === 0} onClick={() => go(at - 1)}>Back</button>
          <button type="button" class="g-btn v-primary" disabled={at === count - 1} onClick={() => go(at + 1)}>{at === count - 1 ? "Done" : "Next"}</button>
        </div>
      )}
    </div>
  );
}
