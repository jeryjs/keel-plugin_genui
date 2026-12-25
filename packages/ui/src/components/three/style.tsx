// The 3d chunk's CSS (upstream used Tailwind, which doesn't reach inside the shadow root).
const CSS = `
.t3-col{display:flex;flex-direction:column;gap:4px;min-width:0}
.t3-box{position:relative;min-width:0;overflow:hidden;user-select:none;border-radius:10px}
.t3-box.t3-grab{cursor:grab}.t3-box.t3-grab:active{cursor:grabbing}
.t3-fill{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover}
.t3-layer{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.t3-label{pointer-events:none;position:absolute;left:0;top:0;white-space:nowrap;line-height:1;color:var(--g-text)}
.t3-xs{font-size:11px}.t3-sm{font-size:12px}.t3-body{font-size:13px}.t3-lg{font-size:15px;font-weight:500}
.t3-tip{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;font-size:12px;padding:3px 7px;border-radius:6px;background:var(--g-bg);border:1px solid var(--g-border);color:var(--g-text);pointer-events:none}
.t3-note{margin:0;font-size:12px;color:var(--g-dim)}
`;
export const Style = () => <style>{CSS}</style>;
