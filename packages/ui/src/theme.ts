// The block's stylesheet, scoped by the shadow root. Colors come from Keel's
// theme variables, so light and dark follow the app; fallbacks keep tests and
// previews readable. Classes are g-* semantic names (upstream used Tailwind,
// which does not reach inside a shadow root).
export const CSS = `
:host{--g-accent:var(--accent,#3b82f6);--g-accent-soft:var(--accent-soft,rgba(59,130,246,.12));--g-on-accent:var(--accent-contrast,#fff);
--g-text:var(--text,#1f2328);--g-strong:var(--g-text);--g-dim:var(--text-dim,#57606a);--g-faint:var(--text-faint,#8c959f);
--g-border:var(--border,#d0d7de);--g-border-soft:var(--border-soft,var(--g-border));--g-bg:var(--bg,#fff);--g-elev:var(--bg-elev,#f6f8fa);
--g-elev2:var(--bg-elev2,var(--g-elev));--g-input:var(--bg-input,var(--g-bg));--g-code-bg:var(--code-bg,var(--g-elev));--g-code:var(--code-text,var(--g-text));
--g-good:#1a7f37;--g-warn:var(--warning,#b7791f);--g-bad:var(--danger,#cf222e);--g-info:var(--g-accent);--g-r:var(--radius-sm,6px);
display:block;width:100%;color:var(--g-text);font:inherit;line-height:1.5}
*,*::before,*::after{box-sizing:border-box}
button,input,select,textarea{font:inherit;color:inherit}
.g-root{display:flex;flex-direction:column;gap:12px;min-width:0}
.g-col{display:flex;flex-direction:column;gap:12px;min-width:0}
.g-card{border:1px solid var(--g-border);border-radius:12px;background:var(--g-bg);padding:16px 20px;min-width:0}
.g-card>.g-col{gap:16px}
.g-tile{display:flex;flex:1;flex-direction:column;gap:10px;border-radius:8px;background:var(--g-elev);padding:12px 14px;min-width:0}
.g-title{margin:0;font-size:15px;font-weight:600;color:var(--g-strong);letter-spacing:-.01em}
.g-tile>.g-title{font-size:14px;font-weight:500}
.g-row{display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px 20px;min-width:0}
.g-row>.g-cell{display:flex;flex:1;flex-direction:column;min-width:10rem;align-self:stretch}
.g-row>.g-cell.g-intrinsic{flex:none;min-width:0;max-width:100%}
.g-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(7.5rem,1fr));gap:16px 24px}
.g-grid{display:grid;gap:12px;min-width:0}
.g-grid>*{display:flex;flex-direction:column;min-width:0}
.g-hr{height:1px;border:0;margin:0;background:var(--g-border);width:100%}
.g-tabs{display:flex;gap:16px;border-bottom:1px solid var(--g-border);overflow-x:auto;scrollbar-width:none}
.g-tab{margin-bottom:-1px;padding:0 0 8px;border:0;border-bottom:2px solid transparent;background:none;cursor:pointer;font-size:13px;color:var(--g-dim);white-space:nowrap}
.g-tab[aria-selected=true]{border-color:var(--g-strong);color:var(--g-strong);font-weight:500}
.g-details>button{display:flex;gap:6px;align-items:flex-start;width:100%;padding:0;border:0;background:none;cursor:pointer;text-align:left;font-weight:500}
.g-details>button .g-icon{margin-top:3px;transition:transform .2s;color:var(--g-dim)}
.g-details[data-open]>button .g-icon{transform:rotate(90deg)}
.g-details>.g-col{padding:12px 0 0 20px}
.g-carousel{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:4px}
.g-carousel>*{flex:0 0 min(16rem,85%);scroll-snap-align:start;display:flex;flex-direction:column}
.g-md>:first-child{margin-top:0}.g-md>:last-child{margin-bottom:0}
.g-md p,.g-md ul,.g-md ol,.g-md blockquote,.g-md pre{margin:0 0 8px}
.g-md ul,.g-md ol{padding-left:20px}
.g-md blockquote{border-left:3px solid var(--g-border);padding-left:10px;color:var(--g-dim)}
.g-h{font-weight:600;color:var(--g-strong);margin:4px 0 6px}.g-h1{font-size:17px}.g-h2{font-size:15px}.g-h3{font-size:14px}
.g-task{list-style:none;margin-left:-20px}
.g-icode{font-family:var(--font-mono,ui-monospace,monospace);font-size:.9em;background:var(--g-code-bg);padding:1px 4px;border-radius:4px}
.g-pre{font-family:var(--font-mono,ui-monospace,monospace);font-size:12.5px;background:var(--g-code-bg);color:var(--g-code);border:1px solid var(--code-border,var(--g-border-soft));border-radius:var(--g-r);padding:10px 12px;overflow:auto;margin:0;line-height:1.55}
.g-link{color:var(--g-accent);text-decoration:none}.g-link:hover{text-decoration:underline}
.g-icon{flex:none;vertical-align:-3px}
.g-dim{color:var(--g-dim)}.g-small{font-size:12px;line-height:16px}.g-mono{font-family:var(--font-mono,ui-monospace,monospace)}
.g-metric{display:flex;flex-direction:column;gap:2px;min-width:0}
.g-metric-v{font-size:20px;font-weight:600;line-height:28px;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--g-strong)}
.g-pill{display:inline-block;align-self:flex-start;width:fit-content;max-width:100%;border-radius:999px;padding:2px 8px;font-size:11px;font-weight:500;line-height:16px;background:var(--g-elev2);color:var(--g-dim)}
.g-pill.p-good{background:color-mix(in srgb,var(--g-good) 12%,transparent);color:var(--g-good)}
.g-pill.p-warn{background:color-mix(in srgb,var(--g-warn) 14%,transparent);color:var(--g-warn)}
.g-pill.p-bad{background:color-mix(in srgb,var(--g-bad) 10%,transparent);color:var(--g-bad)}
.g-pill.p-info{background:var(--g-accent-soft);color:var(--g-accent)}
.g-dot{display:inline-block;width:6px;height:6px;border-radius:50%;flex:none;background:var(--g-faint)}
.g-dot.p-good{background:var(--g-good)}.g-dot.p-warn{background:var(--g-warn)}.g-dot.p-bad{background:var(--g-bad)}.g-dot.p-info{background:var(--g-accent)}
.g-callout{display:flex;gap:10px;border-radius:8px;padding:10px 12px;background:var(--g-elev);border-left:3px solid var(--g-faint)}
.g-callout.p-good{border-color:var(--g-good)}.g-callout.p-warn{border-color:var(--g-warn)}.g-callout.p-bad{border-color:var(--g-bad)}.g-callout.p-info{border-color:var(--g-accent)}
.g-kv{display:grid;grid-template-columns:minmax(6rem,max-content) minmax(0,1fr);gap:6px 16px;margin:0}
.g-kv dt{color:var(--g-dim)}.g-kv dd{margin:0;overflow-wrap:anywhere}
.g-img{max-width:100%;border-radius:8px;display:block}
.g-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--g-border);background:var(--g-bg);border-radius:var(--g-r);padding:5px 12px;cursor:pointer;font-size:13px;font-weight:500;line-height:20px}
.g-btn:hover{background:var(--g-elev)}.g-btn:disabled{opacity:.5;cursor:default}
.g-btn.v-primary{background:var(--g-accent);border-color:var(--g-accent);color:var(--g-on-accent)}
.g-btn.v-destructive{color:var(--g-bad);border-color:color-mix(in srgb,var(--g-bad) 40%,transparent)}
.g-btn[aria-pressed=true]{border-color:var(--g-accent);background:var(--g-accent-soft)}
.g-btns{display:flex;flex-wrap:wrap;gap:8px}
.g-quiet{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:0;cursor:pointer;color:var(--g-dim);font-size:12px}.g-quiet:hover{color:var(--g-text)}
.g-filelink{display:inline-flex;align-items:center;gap:6px;border:0;background:none;padding:0;cursor:pointer;font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;color:var(--g-accent)}
.g-listrows{display:flex;flex-direction:column;margin:0;padding:0;list-style:none}
.g-listrow{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--g-border-soft)}
.g-listrow:first-child{border-top:0}
.g-listrow[role=button]{cursor:pointer}.g-listrow[role=button]:hover{background:var(--g-elev)}
.g-grow{flex:1;min-width:0}
.g-entity{display:flex;gap:12px;align-items:flex-start}
.g-entity img{width:64px;height:64px;object-fit:cover;border-radius:8px}
.g-chips{display:flex;flex-wrap:wrap;gap:6px}.g-picked{cursor:default;border-color:var(--g-accent);color:var(--g-accent)}
.g-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--g-border);border-radius:999px;padding:2px 10px;font-size:12px;background:var(--g-bg);cursor:pointer;color:var(--g-text)}
.g-err{color:var(--g-bad);font-size:12px;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.g-diag{font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;color:var(--g-bad);background:var(--g-elev);border-radius:var(--g-r);padding:8px 10px;white-space:pre-wrap;margin:0}
.g-pending{height:24px;border-radius:6px;background:var(--g-elev);animation:g-pulse 1.4s ease-in-out infinite}
@keyframes g-pulse{50%{opacity:.5}}
.g-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.g-label{font-size:12px;color:var(--g-dim);font-weight:500}
.g-inline{display:flex;align-items:center;gap:10px;min-width:0}
.g-readout{min-width:2.5em;text-align:right;font-variant-numeric:tabular-nums;font-weight:500}
.g-range{flex:1;accent-color:var(--g-accent)}
.g-input{width:100%;border:1px solid var(--g-border);border-radius:var(--g-r);background:var(--g-input);padding:6px 10px;min-width:0}
.g-input:focus,.g-cellinput:focus{outline:2px solid var(--g-accent-soft);border-color:var(--g-accent)}
textarea.g-input{resize:vertical}
.g-stepper{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--g-border);border-radius:var(--g-r);padding:2px;width:fit-content}
.g-stepper button,.g-iconbtn{display:inline-flex;border:0;background:none;padding:5px;border-radius:4px;cursor:pointer;color:var(--g-dim)}
.g-stepper button:hover,.g-iconbtn:hover{background:var(--g-elev)}.g-stepper button:disabled{opacity:.4}
.g-stepper .g-readout{text-align:center}
.g-toggle{display:inline-flex;align-items:center;gap:8px;cursor:pointer}
.g-toggle input{position:absolute;opacity:0;width:1px;height:1px}
.g-switch{width:30px;height:18px;border-radius:9px;background:var(--g-border);position:relative;transition:background .15s;flex:none}
.g-switch::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:transform .15s}
.g-toggle input:checked+.g-switch{background:var(--g-accent)}.g-toggle input:checked+.g-switch::after{transform:translateX(12px)}
.g-toggle input:focus-visible+.g-switch{outline:2px solid var(--g-accent-soft)}
.g-seg{display:inline-flex;flex-wrap:wrap;gap:2px;padding:2px;border-radius:var(--g-r);background:var(--g-elev);width:fit-content;max-width:100%}
.g-seg button{border:0;background:none;border-radius:4px;padding:4px 10px;cursor:pointer;color:var(--g-dim);font-size:13px}
.g-seg button[aria-checked=true]{background:var(--g-bg);color:var(--g-strong);box-shadow:0 1px 2px rgba(0,0,0,.12);font-weight:500}
.g-check{display:flex;align-items:flex-start;gap:8px;cursor:pointer}.g-check input{margin-top:4px;accent-color:var(--g-accent)}
.g-rating{display:inline-flex;gap:2px}.g-rating button{border:0;background:none;padding:2px;cursor:pointer;color:var(--g-border)}
.g-rating button.on{color:#e3a008}.g-rating button.on svg{fill:currentColor}
.g-optcard{display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;border:1px solid var(--g-border);border-radius:8px;background:var(--g-bg);padding:10px 12px;cursor:pointer}
.g-optcard img{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:6px}
.g-optcard[aria-pressed=true]{border-color:var(--g-accent);box-shadow:0 0 0 1px var(--g-accent);background:var(--g-accent-soft)}
.g-swatches{display:flex;flex-wrap:wrap;gap:10px}
.g-swatch{display:flex;flex-direction:column;align-items:center;gap:4px;border:0;background:none;padding:2px;cursor:pointer;max-width:6rem}
.g-swatch:disabled{cursor:default}.g-swatch>span:first-child{width:40px;height:40px;border-radius:8px;border:1px solid var(--g-border)}
.g-swatch[aria-pressed=true]>span:first-child{outline:2px solid var(--g-accent);outline-offset:2px}
.g-swatch .g-small{overflow-wrap:anywhere;text-align:center;color:var(--g-dim)}
.g-tablewrap{overflow-x:auto;min-width:0}
.g-table{border-collapse:collapse;width:100%;font-size:13px}
.g-table th{text-align:left;font-weight:500;color:var(--g-dim);font-size:12px;padding:6px 10px;border-bottom:1px solid var(--g-border)}
.g-table td{padding:6px 10px;border-bottom:1px solid var(--g-border-soft);vertical-align:top}
.g-table tr:last-child td{border-bottom:0}.g-table .num{text-align:right;font-variant-numeric:tabular-nums}
.g-cellinput{width:100%;min-width:4rem;border:1px solid transparent;border-radius:4px;background:none;padding:3px 6px}
.g-cellinput:hover{border-color:var(--g-border)}
.g-bar{height:6px;border-radius:999px;background:var(--g-elev2);overflow:hidden}.g-bar>div{height:100%;border-radius:999px;transition:width .5s}
.g-steps,.g-timeline,.g-tree{list-style:none;margin:0;padding:0}
.g-steps>li{display:flex;gap:12px;position:relative;padding-bottom:12px}.g-steps>li:last-child{padding-bottom:0}
.g-steps>li:not(:last-child)::before{content:"";position:absolute;left:9.5px;top:24px;bottom:2px;width:1px;background:var(--g-border)}
.g-stepmark{display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;font-size:11px;font-weight:600;flex:none;background:var(--g-elev2);color:var(--g-dim)}
.s-done .g-stepmark{background:color-mix(in srgb,var(--g-good) 14%,transparent);color:var(--g-good)}.s-current .g-stepmark{background:var(--g-accent-soft);color:var(--g-accent)}
.s-blocked .g-stepmark{background:color-mix(in srgb,var(--g-bad) 12%,transparent);color:var(--g-bad)}.s-current .g-steptitle{font-weight:500}.s-todo .g-steptitle{color:var(--g-dim)}
.g-timeline>li{display:flex;gap:10px;align-items:flex-start;padding:4px 0}.g-ttime{min-width:4.5em;padding-top:2px}
.g-tdot{width:8px;height:8px;border-radius:50%;margin-top:7px;flex:none}
.g-tree .g-tree{padding-left:18px}.g-tree li{padding:1px 0}
.g-spark{width:100%;min-width:60px;height:24px;display:block}
.g-gauge{display:flex;flex-direction:column;align-items:center;min-width:0}.g-gauge svg{width:100%;max-width:160px}
.g-gaugev{font-size:15px;font-weight:600;fill:var(--g-strong)}
.g-segbar{display:flex;height:10px;border-radius:999px;overflow:hidden;gap:2px}
.g-legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px}.g-legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px}
.g-cal{display:flex;flex-direction:column;gap:8px}.g-calgrid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}
.g-calhead{text-align:center}.g-calday{min-height:56px;border-radius:4px;background:var(--g-elev);padding:3px 4px;display:flex;flex-direction:column;gap:2px;min-width:0}
.g-calday.out{opacity:.45}.g-calev{font-size:11px;line-height:14px;border-left:2px solid;padding-left:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.g-heat{width:100%;max-height:120px}
.g-codebox{position:relative;display:flex;flex-direction:column;gap:6px;min-width:0}
.g-codelang{position:absolute;right:36px;top:8px;font-size:11px;color:var(--g-faint)}.g-copy{position:absolute;right:4px;top:4px}
.k-k{color:#8250df}.k-s{color:#0a7a3d}.k-n{color:#b35900}.k-c{color:var(--g-faint);font-style:italic}
.g-lined .g-ln::before{content:attr(data-n);display:inline-block;width:3em;margin-right:12px;text-align:right;color:var(--g-faint)}
.g-diff span{display:block}.d-a{background:color-mix(in srgb,var(--g-good) 14%,transparent)}.d-d{background:color-mix(in srgb,var(--g-bad) 12%,transparent)}.d-h{color:var(--g-accent)}
.g-diagram{overflow-x:auto}.g-diagram svg{max-width:100%;height:auto}
.g-chart{width:100%;max-height:260px;display:block;overflow:visible}.g-pie{max-width:200px;align-self:center}
.g-axis line,.g-axis polygon{stroke:var(--g-border-soft);stroke-width:1}.g-axis text,.g-axis-t{font-size:9px;fill:var(--g-dim)}
.g-funnel{display:flex;flex-direction:column;gap:2px;font-size:12px}.g-funnel>div{height:14px;border-radius:3px}
.g-heatmap{display:grid;gap:2px;align-items:center;font-size:11px}.g-hcell{display:block;height:18px;border-radius:3px}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
:host([data-motion=off]) *{animation:none!important;transition:none!important}
/* Tone classes last so they win over base colors at equal specificity. */
.t-good{color:var(--g-good)}.t-warn{color:var(--g-warn)}.t-bad{color:var(--g-bad)}.t-info{color:var(--g-info)}
`;
