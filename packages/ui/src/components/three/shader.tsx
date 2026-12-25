// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/Shader.tsx (Preact, g-* CSS).
// Shadertoy-style GLSL (mainImage, iTime, iResolution, iMouse, iChannel0-3 buffers, named inputs),
// compiled by shaderGl.ts. Same GPU slot budget and last-frame snapshots as Scene.
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { MAX_TEXTURES } from "@genui/catalog/three/glsl";
import { checkShader } from "@genui/catalog/three/glsl-check";
import { shaderErrors, shaderInputNames, shaderPasses } from "@genui/catalog/three/shader-args";
import { useHost, useRuntime } from "../../host";
import { ErrorLine } from "../../render";
import { finiteNumber, isBinding, isObject, list, text, type Props } from "../../values";
import { keepSnapshot, snapshot, useFrameLoop, useGpuSlot } from "./gpu";
import { ShaderGl, type Blend, type ShaderFrame } from "./shaderGl";
import { Style } from "./style";

const BLENDS: Record<string, Blend> = { light: "light", alpha: "alpha", opaque: "opaque" };

function inputValue(value: unknown): number {
  const plain = isBinding(value) ? value.value : value;
  if (typeof plain === "boolean") return plain ? 1 : 0;
  return finiteNumber(plain) ?? 0;
}

async function loadTexture(url: string | null, path: string): Promise<{ ok: true; image: ImageBitmap } | { ok: false; error: string }> {
  if (url === null) return { ok: false, error: `textures: ${path} can't be shown here` };
  try {
    const blob = await (await fetch(url)).blob();
    return { ok: true, image: await createImageBitmap(blob, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }) };
  } catch (cause) {
    return { ok: false, error: `textures: ${path} can't be decoded (${cause instanceof Error ? cause.message : String(cause)})` };
  }
}

interface FrameState {
  width: number; time: number; frame: number; yaw: number; pitch: number; zoom: number;
  mouse: [number, number, number, number];
  drag: { x: number; y: number; yaw: number; pitch: number } | null;
  pendingDraw: boolean;
}

/** GLSL is parsed here (in this lazy chunk), not in the eager catalog; broken code never reaches the GPU. */
export function Shader({ props }: { props: Props }) {
  const problems = useMemo(() => { const shape = shaderErrors(props); return shape.length > 0 ? shape : checkShader(shaderPasses(props), shaderInputNames(props), Math.min(MAX_TEXTURES, list(props.textures).length)); }, [props]);
  if (problems.length > 0) return <div class="t3-col">{problems.slice(0, 3).map((m) => <ErrorLine key={m} message={"Shader: " + m} />)}</div>;
  return <ShaderView props={props} />;
}

function ShaderView({ props }: { props: Props }) {
  const host = useHost();
  const { blockKey } = useRuntime();
  const passes = useMemo(() => shaderPasses(props), [props]);
  const inputNames = useMemo(() => shaderInputNames(props), [props]);
  const textureKey = list(props.textures).slice(0, MAX_TEXTURES).map(text).join("\n");
  const texturePaths = useMemo(() => (textureKey === "" ? [] : textureKey.split("\n")), [textureKey]);
  const height = Math.min(720, Math.max(120, finiteNumber(props.height) ?? 320));
  const blend = BLENDS[text(props.blend)] ?? "light";
  const bloom = Math.min(3, Math.max(0, finiteNumber(props.bloom) ?? 0));
  const orbit = props.orbit === true;
  const spin = Math.min(3, Math.max(-3, finiteNumber(props.spin) ?? 0));
  const animate = props.animate !== false;
  const cam = (isObject(props.camera) ? props.camera : {}) as Record<string, unknown>;
  const yaw = finiteNumber(cam.yaw) ?? 0;
  const pitch = Math.min(1.5, Math.max(-1.5, finiteNumber(cam.pitch) ?? 0));
  const zoom = Math.min(5, Math.max(0.2, finiteNumber(cam.zoom) ?? 1));
  const moving = animate || spin !== 0 || passes.length > 1;
  const programKey = JSON.stringify([passes, inputNames, texturePaths.length]);
  const snapKey = `shader:${blockKey}:${programKey}`;
  const frameRef = useRef<HTMLDivElement>(null);
  const { active, visible } = useGpuSlot(frameRef);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [gpu, setGpu] = useState<ShaderGl | null>(null);
  const [generation, setGeneration] = useState(0);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [shot, setShot] = useState(() => snapshot(snapKey));
  const [textures, setTextures] = useState<readonly (ImageBitmap | null)[]>([]);
  const [textureErrors, setTextureErrors] = useState<readonly string[]>([]);
  const state = useRef<FrameState>({ width: 0, time: 0, frame: 0, yaw, pitch, zoom, mouse: [0, 0, -1, -1], drag: null, pendingDraw: false });
  const inputsProp = props.inputs;
  const inputs = inputNames.map((n) => inputValue(isObject(inputsProp) ? (inputsProp as Record<string, unknown>)[n] : undefined));
  const latest = useRef({ inputs, blend, bloom, height, spin, animate });
  latest.current = { inputs, blend, bloom, height, spin, animate };
  useEffect(() => void Object.assign(state.current, { yaw, pitch, zoom }), [yaw, pitch, zoom]);
  const gpuRef = useRef<ShaderGl | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  canvasRef.current = canvas;

  const paint = useCallback((delta: number) => {
    const now = state.current;
    now.pendingDraw = false;
    const target = gpuRef.current;
    const el = canvasRef.current;
    if (target === null || el === null || !target.ready) return;
    const l = latest.current;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(now.width * ratio));
    const h = Math.max(1, Math.round(l.height * ratio));
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    if (l.animate) now.time += delta;
    if (now.drag === null) now.yaw += l.spin * delta;
    const frame: ShaderFrame = { width: w, height: h, pixelRatio: ratio, time: now.time, delta, frame: now.frame, mouse: now.mouse, camera: [now.yaw, now.pitch, now.zoom, 0], inputs: l.inputs, blend: l.blend, bloom: l.bloom };
    target.draw(frame);
    now.frame += 1;
  }, []);
  const requestDraw = useCallback(() => {
    if (state.current.pendingDraw) return;
    state.current.pendingDraw = true;
    requestAnimationFrame(() => { if (state.current.pendingDraw) paint(0); });
  }, [paint]);
  useFrameLoop(gpu !== null && visible && moving, (_t, dt) => paint(dt));

  useEffect(() => {
    if (!active || canvas === null) return;
    const created = ShaderGl.create(canvas);
    if (typeof created === "string") { setUnavailable(created); return; }
    setUnavailable(null);
    gpuRef.current = created;
    setGpu(created);
    const onLost = (e: Event) => { e.preventDefault(); created.lost = true; gpuRef.current = null; setGpu(null); };
    const onRestored = () => setGeneration((g) => g + 1);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    return () => {
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (created.ready && canvas.width > 0) { paint(0); keepSnapshot(snapKey, canvas); setShot(snapshot(snapKey)); }
      created.dispose();
      gpuRef.current = null;
      setGpu(null);
    };
  }, [active, canvas, generation]);
  useEffect(() => {
    if (gpu === null) return;
    setCompileError(gpu.compile(passes, inputNames, texturePaths.length));
    requestDraw();
  }, [gpu, programKey, requestDraw]);
  useEffect(() => {
    if (texturePaths.length === 0) { setTextures([]); setTextureErrors([]); return; }
    let live = true;
    const loaded: ImageBitmap[] = [];
    void Promise.all(texturePaths.map((p) => loadTexture(host.imageUrl(p), p))).then((results) => {
      for (const r of results) if (r.ok) loaded.push(r.image);
      if (!live) { for (const i of loaded) i.close(); return; }
      setTextures(results.map((r) => (r.ok ? r.image : null)));
      setTextureErrors(results.flatMap((r) => (r.ok ? [] : [r.error])));
    });
    return () => { live = false; for (const i of loaded) i.close(); setTextures([]); };
  }, [texturePaths]);
  useEffect(() => {
    if (gpu === null) return;
    for (let i = 0; i < MAX_TEXTURES; i++) gpu.setTexture(i, textures[i] ?? null);
    requestDraw();
  }, [gpu, textures, requestDraw]);
  const inputsKey = inputs.join(",");
  useEffect(() => requestDraw(), [inputsKey, blend, bloom, height, yaw, pitch, zoom, requestDraw]);
  useEffect(() => {
    const el = frameRef.current;
    if (el === null || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => { state.current.width = el.clientWidth; requestDraw(); });
    state.current.width = el.clientWidth;
    ro.observe(el);
    return () => ro.disconnect();
  }, [requestDraw]);

  const devicePoint = (e: PointerEvent): [number, number] => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const r = Math.min(2, window.devicePixelRatio || 1);
    return [(e.clientX - b.left) * r, (b.bottom - e.clientY) * r];
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const now = state.current;
    const [x, y] = devicePoint(e);
    now.mouse = [x, y, x, y];
    if (orbit) {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      now.drag = { x: e.clientX, y: e.clientY, yaw: now.yaw, pitch: now.pitch };
    }
    requestDraw();
  };
  const onMove = (e: PointerEvent) => {
    const now = state.current;
    const [x, y] = devicePoint(e);
    now.mouse = [x, y, now.mouse[2], now.mouse[3]];
    if (now.drag !== null) {
      now.yaw = now.drag.yaw - (e.clientX - now.drag.x) * 0.01;
      now.pitch = Math.min(1.5, Math.max(-1.5, now.drag.pitch + (e.clientY - now.drag.y) * 0.01));
    }
    requestDraw();
  };
  const onUp = () => {
    const now = state.current;
    now.mouse = [now.mouse[0], now.mouse[1], -1, -1];
    now.drag = null;
    requestDraw();
  };
  const errors = [unavailable, compileError, ...textureErrors].filter((e): e is string => e !== null);
  const eightBit = gpu !== null && !gpu.floatTargets && (passes.length > 1 || bloom > 0);
  return (
    <div class="t3-col">
      <Style />
      <div ref={frameRef} class={"t3-box" + (orbit ? " t3-grab" : "")} style={{ height: height + "px", touchAction: orbit ? "pan-y" : "auto" }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        {active || gpu !== null ? <canvas key={generation} ref={setCanvas} class="t3-fill" />
          : shot !== null ? <img class="t3-fill" src={shot} alt="" draggable={false} /> : null}
      </div>
      {errors.map((m) => <ErrorLine key={m} message={m} />)}
      {eightBit ? <p class="t3-note">This GPU can't render to float textures, so buffers and bloom keep 8 bits per channel.</p> : null}
    </div>
  );
}
