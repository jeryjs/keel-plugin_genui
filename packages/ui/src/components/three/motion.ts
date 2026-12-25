// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/motion.ts.
// Keel has no Animations setting; only the system's prefers-reduced-motion applies.
export function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
export function useAnimationsOff(): boolean {
  return false;
}
