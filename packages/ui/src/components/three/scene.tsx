// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/Scene.tsx (Preact, g-* CSS).
// three.js scene: drag to orbit, ctrl/⌘+wheel or pinch to zoom, double click resets. Holds a WebGL
// context only while near the viewport and among the 6 most recently seen (gpu.ts); otherwise shows
// its last frame. Animation follows prefers-reduced-motion.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { isFunctionValue } from "@genui/lang";
import { readCamera, readScene, type SceneObject } from "@genui/catalog/three/scene";
import { useRuntime } from "../../host";
import { ErrorLine } from "../../render";
import { finiteNumber, type Props } from "../../values";
import { keepSnapshot, resolveColor, snapshot, useFrameLoop, useGpuSlot } from "./gpu";
import { MAX_PITCH, MAX_ZOOM, MIN_ZOOM, type Orbit } from "./sceneMath";
import { SceneWorld, type Hint, type LabelSize } from "./sceneWorld";
import { Style } from "./style";

const LABEL_CLASS: Record<LabelSize, string> = { xs: "t3-label t3-xs", sm: "t3-label t3-sm", body: "t3-label t3-body", lg: "t3-label t3-lg" };
const EDGE_FADE = 0.15;

export function Scene({ props }: { props: Props }) {
  const { blockKey } = useRuntime();
  const height = Math.min(720, Math.max(120, finiteNumber(props.height) ?? 320));
  const orbitable = props.orbit !== false;
  const spin = finiteNumber(props.spin) ?? 0;
  const objects = props.objects ?? null;
  const animated = typeof props.animate === "boolean" ? props.animate : isFunctionValue(objects);
  const { camera } = useMemo(() => readCamera(props.camera), [props.camera]);
  const still = useMemo(() => (animated ? null : readScene(objects, 0)), [objects, animated]);
  const container = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const { active, visible } = useGpuSlot(container);
  const snapKey = `${blockKey || "preview"}|scene|${useId()}`;
  const [snap, setSnap] = useState(() => snapshot(snapKey));
  const [world, setWorld] = useState<SceneWorld | null>(null);
  const [generation, setGeneration] = useState(0);
  const [lost, setLost] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [width, setWidth] = useState<number | null>(null);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [assetErrors, setAssetErrors] = useState<readonly string[]>([]);
  const [hint, setHint] = useState<Hint | null>(null);
  const orbit = useRef<Orbit>({ ...camera });
  const clock = useRef(0);
  const lastGood = useRef<readonly SceneObject[] | null>(null);
  const pending = useRef(0);
  const current = useRef<SceneWorld | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);

  const draw = useCallback(() => {
    if (pending.current !== 0) return;
    pending.current = requestAnimationFrame(() => {
      pending.current = 0;
      current.current?.render(orbit.current);
    });
  }, []);
  const show = useCallback((target: SceneWorld, read: { objects: SceneObject[]; errors: string[] }) => {
    setErrors((prev) => (prev.length === read.errors.length && prev.every((l, i) => l === read.errors[i]) ? prev : read.errors));
    if (read.errors.length === 0) lastGood.current = read.objects;
    target.setObjects(lastGood.current ?? read.objects);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const overlay = overlayRef.current;
    if (!active || canvas === null || overlay === null) return;
    let created: SceneWorld;
    try {
      created = new SceneWorld({
        canvas, overlay, labelClass: LABEL_CLASS,
        // Keel's bridge reads text only; binary models/environments need a binary read op (open decision).
        loadAsset: null,
        onChange: () => created.render(orbit.current),
        onAssetErrors: (e) => setAssetErrors(e),
        onContextLost: () => setLost(true),
        onContextRestored: () => { setLost(false); setGeneration((g) => g + 1); },
      });
    } catch {
      setUnavailable(true);
      return;
    }
    setUnavailable(false);
    setWorld(created);
    current.current = created;
    return () => {
      current.current = null;
      setWorld(null);
      setHint(null);
      if (!created.contextLost) {
        created.render(orbit.current);
        keepSnapshot(snapKey, canvas);
        setSnap(snapshot(snapKey));
      }
      created.dispose();
    };
  }, [active, generation, snapKey]);
  useEffect(() => () => cancelAnimationFrame(pending.current), []);
  useEffect(() => {
    const el = container.current;
    if (el === null || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (world === null || width === null) return;
    world.setSize(width, height, Math.min(devicePixelRatio, 2));
    world.render(orbit.current);
  }, [world, width, height]);
  useEffect(() => {
    const el = container.current;
    if (world === null || el === null) return;
    world.setColors((c) => resolveColor(el, c));
    draw();
  }, [world, draw]);
  useEffect(() => {
    if (world === null) return;
    show(world, still ?? readScene(objects, clock.current));
    draw();
  }, [world, still, objects, show, draw]);
  useEffect(() => {
    orbit.current = { yaw: camera.yaw, pitch: camera.pitch, zoom: camera.zoom };
    draw();
  }, [camera.yaw, camera.pitch, camera.zoom, draw]);
  useFrameLoop(world !== null && visible && !lost && (animated || spin !== 0), (_t, dt) => {
    if (world === null) return;
    clock.current += dt;
    if (animated) show(world, readScene(objects, clock.current));
    orbit.current.yaw += spin * dt;
    world.render(orbit.current);
  });

  const zoomBy = useCallback((f: number) => {
    orbit.current.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, orbit.current.zoom * f));
    draw();
  }, [draw]);
  useEffect(() => {
    const el = container.current;
    if (el === null || !orbitable) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.005));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [orbitable, zoomBy]);

  const local = (e: PointerEvent) => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const onDown = (e: PointerEvent) => {
    if (!orbitable || world === null || (e.pointerType === "mouse" && e.button !== 0)) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
    setHint(null);
  };
  const onMove = (e: PointerEvent) => {
    const at = local(e);
    const prev = pointers.current.get(e.pointerId);
    if (prev === undefined) {
      if (world === null || e.pointerType !== "mouse") return;
      const next = world.hintAt(at.x, at.y);
      setHint((c) => (c?.text === next?.text && c?.x === next?.x && c?.y === next?.y ? c : next));
      return;
    }
    pointers.current.set(e.pointerId, at);
    if (pointers.current.size === 1) {
      const { yaw, pitch, zoom } = orbit.current;
      orbit.current = { yaw: yaw - (at.x - prev.x) * 0.01, pitch: Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch + (at.y - prev.y) * 0.01)), zoom };
      draw();
    } else if (pointers.current.size === 2 && pinch.current !== null) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch.current > 0) zoomBy(d / pinch.current);
      pinch.current = d;
    }
  };
  const onEnd = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    pinch.current = null;
  };

  const fade = `${Math.round(EDGE_FADE * Math.min(width ?? height, height))}px`;
  const mask = `linear-gradient(to right, transparent, #000 ${fade}, #000 calc(100% - ${fade}), transparent), linear-gradient(to bottom, transparent, #000 ${fade}, #000 calc(100% - ${fade}), transparent)`;
  const shown = [...(unavailable ? ["3D needs WebGL, which this browser has turned off"] : []), ...errors, ...assetErrors].slice(0, 4);
  return (
    <div class="t3-col">
      <Style />
      <div ref={container} role="img" aria-label="3D scene" class={"t3-box" + (orbitable ? " t3-grab" : "")}
        style={{ height: height + "px", touchAction: orbitable ? "pan-y" : "auto" }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onEnd} onPointerCancel={onEnd}
        onPointerLeave={() => setHint(null)} onDblClick={() => { if (orbitable) { orbit.current = { ...camera }; draw(); } }}>
        <div aria-hidden class="t3-layer" style={{ maskImage: mask, WebkitMaskImage: mask, maskComposite: "intersect" }}>
          {snap !== null && (!active || lost || world === null) ? <img class="t3-fill" src={snap} alt="" draggable={false} /> : null}
          {active && !unavailable ? <canvas key={generation} ref={canvasRef} class="t3-fill" style={{ visibility: lost ? "hidden" : "visible" }} /> : null}
        </div>
        <div ref={overlayRef} aria-hidden class="t3-layer" />
        {hint !== null ? <div class="t3-tip" style={{ left: hint.x + "px", top: hint.y - 8 + "px" }}>{hint.text}</div> : null}
      </div>
      {shown.map((m) => <ErrorLine key={m} message={m} />)}
    </div>
  );
}
