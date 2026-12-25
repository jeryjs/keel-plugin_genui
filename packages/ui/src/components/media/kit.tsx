// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/webMedia.tsx (Credit, Fill).
// Shared bits of the media chunk; its CSS ships with the chunk.
import { useHost } from "../../host";
import type { FoundImage } from "./lookups";

const CSS = `
.m-col{display:flex;flex-direction:column;gap:8px;min-width:0}
.m-frame{position:relative;overflow:hidden;border:1px solid var(--g-border);border-radius:10px;background:var(--g-elev);min-width:0}
.m-frame>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.m-skel{position:absolute;inset:0;background:var(--g-elev2);animation:m-pulse 1.4s ease-in-out infinite}
@keyframes m-pulse{50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){.m-skel{animation:none}}
.m-note{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:12px;text-align:center;font-size:12px;color:var(--g-dim)}
.m-credit{font-size:11px;line-height:16px;color:var(--g-faint);overflow-wrap:anywhere}
.m-credit button{border:0;background:none;padding:0;color:inherit;text-decoration:underline;cursor:pointer;font:inherit}
.m-cap{font-size:12px;line-height:16px;color:var(--g-text)}
.m-grid{display:grid;gap:8px}
.m-off{margin:0;font-size:12px;color:var(--g-dim)}
.m-hot{position:relative;margin:0 auto;max-width:100%;border-radius:10px;overflow:hidden;border:1px solid var(--g-border)}
.m-hot>img{display:block;width:100%;height:auto}
.m-pin{position:absolute;transform:translate(-50%,-50%);width:28px;height:28px;border-radius:50%;border:2px solid var(--g-bg);background:var(--g-accent);color:var(--g-on-accent);font-size:12px;font-weight:600;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;padding:0}
.m-pin[aria-pressed=true]{background:var(--g-strong);color:var(--g-bg);transform:translate(-50%,-50%) scale(1.12)}
.m-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.m-row{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;border:0;background:none;padding:6px 8px;border-radius:8px;cursor:pointer}
.m-row:hover,.m-row[aria-expanded=true]{background:var(--g-elev)}
.m-num{flex:none;width:22px;height:22px;border-radius:50%;background:var(--g-accent-soft);color:var(--g-accent);font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:center}
.m-rowt{display:flex;flex-direction:column;min-width:0;font-size:13px}
.m-rowt>span:last-child{color:var(--g-dim);font-size:12px}
.m-map{position:relative;height:340px;overflow:hidden;border:1px solid var(--g-border);border-radius:10px;background:#dde3e8;touch-action:none;user-select:none;cursor:grab;outline:none}
.m-map:focus-visible{box-shadow:0 0 0 2px var(--g-accent)}
.m-map img.m-tile{position:absolute;max-width:none;pointer-events:none}.m-map .m-tile-failed{position:absolute;background:var(--g-elev2);outline:1px dashed var(--g-border);outline-offset:-1px}
.m-map svg{position:absolute;inset:0;pointer-events:none}
.m-mark{position:absolute;transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;border:0;background:none;padding:0}
.m-mark>b{min-width:24px;height:24px;padding:0 6px;border-radius:12px;color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)}
.m-mark>i{width:2px;height:7px;background:#fff}
.m-drop{animation:m-drop .42s ease-out}
@keyframes m-drop{from{transform:translate(-50%,-160%);opacity:0}}
@media (prefers-reduced-motion:reduce){.m-drop{animation:none}}
.m-ctl{position:absolute;right:8px;top:8px;display:flex;flex-direction:column;border:1px solid var(--g-border);border-radius:8px;overflow:hidden;background:var(--g-bg)}
.m-ctl button{width:30px;height:30px;border:0;background:var(--g-bg);cursor:pointer;font-size:16px;line-height:1}
.m-ctl button+button{border-top:1px solid var(--g-border)}
.m-attr{position:absolute;right:0;bottom:0;background:rgba(255,255,255,.8);color:#333;font-size:10px;padding:1px 5px;border-top-left-radius:6px}
.m-attr button{border:0;background:none;padding:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer}
.m-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--g-dim)}
.m-legend span{display:inline-flex;align-items:center;gap:5px}
.m-legend i{width:10px;height:10px;border-radius:50%}
.m-photo{width:100%;max-width:280px;aspect-ratio:4/3;margin-top:6px}
`;
export const Style = () => <style>{CSS}</style>;

export function Link({ url, children }: { url: string | null; children: string }) {
  const host = useHost();
  if (url === null) return <>{children}</>;
  return <button type="button" onClick={(e) => { e.stopPropagation(); host.openUrl(url); }}>{children}</button>;
}

/** Author, licence and source: what a Commons licence asks to be credited. */
export function Credit({ image }: { image: FoundImage }) {
  return (
    <div class="m-credit">
      <Link url={image.sourceUrl}>{image.creator}</Link>{" · "}<Link url={image.licenseUrl}>{image.license}</Link>
      {image.articleUrl ? <>{" · "}<Link url={image.articleUrl}>Wikipedia</Link></> : null}
    </div>
  );
}

export const OffLine = ({ what }: { what: string }) => <p class="m-off">{what}: web lookups are off (Generative UI plugin settings).</p>;
