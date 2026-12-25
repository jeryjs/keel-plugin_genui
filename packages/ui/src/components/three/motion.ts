// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/motion.ts.
// Motion follows the plugin's Animations setting and the system's prefers-reduced-motion.
import { useEffect, useState } from "preact/hooks";
import { motionOff, onUiSettings, uiSettings } from "../../settings";

export function reducedMotion(): boolean {
  return motionOff();
}

/** True while the Animations setting is off; re-renders when it changes. */
export function useAnimationsOff(): boolean {
  const [off, setOff] = useState(() => !uiSettings().animations);
  useEffect(() => onUiSettings((s) => setOff(!s.animations)), []);
  return off;
}
