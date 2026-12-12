/* Intentionally scoped to the middle pane. Keep native canvas and text colors
 * so Zotero's Light, Dark and high contrast settings remain authoritative. */
var PaperLoopWorkbenchStyle = `
#paperloop-inline-board {
 --pl-text:CanvasText;
 --pl-bg:Canvas;
 --pl-accent:#196956;
 --pl-coral:#b04e35;
 --pl-warn:#93530f;
 --pl-soft:color-mix(in srgb,var(--pl-accent) 9%,var(--pl-bg));
 --pl-quiet:color-mix(in srgb,var(--pl-text) 63%,var(--pl-bg));
 --pl-dim:color-mix(in srgb,var(--pl-text) 53%,var(--pl-bg));
 --pl-fill:color-mix(in srgb,var(--pl-text) 3%,var(--pl-bg));
 --pl-line:color-mix(in srgb,var(--pl-text) 12%,var(--pl-bg));
 --pl-outline:color-mix(in srgb,var(--pl-text) 19%,var(--pl-bg));
 --pl-hover:color-mix(in srgb,var(--pl-text) 6%,var(--pl-bg));
 --pl-gutter:16px;
 display:flex;flex:1 1 0%;flex-direction:column;min-height:0;min-width:0;
 background:var(--pl-bg);color:var(--pl-text);font:13px/1.45 system-ui,sans-serif;overflow:hidden;
}
@media(prefers-color-scheme:dark){
 #paperloop-inline-board{--pl-accent:#80d5ba;--pl-coral:#ffac91;--pl-warn:#efbd7b}
}
#paperloop-inline-board *{box-sizing:border-box}
#paperloop-inline-board [hidden]{display:none!important}
#paperloop-inline-board button {
 display:inline-flex;justify-content:center;align-items:center;flex:none;gap:5px;
 appearance:none;box-shadow:none;min-width:0;min-height:28px;line-height:1.3;
 font:inherit;font-size:12px;font-weight:500;color:inherit;background:transparent;
 border:1px solid transparent;border-radius:6px;white-space:nowrap;
 padding:4px 8px;margin:0;cursor:pointer;
}
#paperloop-inline-board button:enabled:hover{background:var(--pl-hover)}
#paperloop-inline-board button:enabled:active{background:var(--pl-line)}
#paperloop-inline-board button:disabled{opacity:.45;cursor:default}
#paperloop-inline-board :is(button,.pl-list):focus-visible{outline:2px solid var(--pl-accent);outline-offset:-2px}
#paperloop-inline-board svg{display:block;flex:none;width:15px;height:15px;pointer-events:none}
#paperloop-inline-board .pl-top,#paperloop-inline-board .pl-tools,#paperloop-inline-board .pl-bottom,
#paperloop-inline-board .pl-agentInfo,#paperloop-inline-board .pl-detail,
#paperloop-inline-board .pl-file,#paperloop-inline-board .pl-status {
 display:flex;align-items:center;gap:8px;flex:none;min-width:0;padding:8px var(--pl-gutter)
}
#paperloop-inline-board .pl-top{padding-block:10px 6px;gap:7px}
#paperloop-inline-board .pl-brand{font:600 17px/1.4 'Segoe Print','Bradley Hand',cursive;letter-spacing:-.7px;color:var(--pl-text);flex:none}
#paperloop-inline-board .pl-brand b{font-weight:inherit;color:var(--pl-coral)}
#paperloop-inline-board .pl-heading,#paperloop-inline-board .pl-filename,
#paperloop-inline-board .pl-count,#paperloop-inline-board .pl-meta,#paperloop-inline-board .pl-target {
 min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
#paperloop-inline-board .pl-heading {
 flex:1;font-size:13px;font-weight:600;padding-inline-start:12px;margin-inline:5px auto;
 border-inline-start:1px solid var(--pl-outline)
}
#paperloop-inline-board .pl-top [data-action=mode],#paperloop-inline-board [data-action=word],
#paperloop-inline-board .pl-controls button{background:var(--pl-bg);border-color:var(--pl-outline)}
#paperloop-inline-board .pl-top [data-action=mode]:enabled:hover,#paperloop-inline-board [data-action=word]:enabled:hover,
#paperloop-inline-board .pl-controls button:enabled:hover {background:var(--pl-fill);border-color:var(--pl-accent);color:var(--pl-accent)}
#paperloop-inline-board :is([data-action=agent],[data-action=word]) {color:var(--pl-accent)}
#paperloop-inline-board [data-action=agent][aria-expanded=true]{background:var(--pl-soft)}
#paperloop-inline-board [data-action=agent] svg:last-child{width:11px}
#paperloop-inline-board [data-action=agent][aria-expanded=true] svg:last-child{transform:rotate(180deg)}
#paperloop-inline-board.pl-off{flex:0 0 auto;min-height:44px;border-block-start:1px solid var(--pl-line)}
#paperloop-inline-board.pl-off .pl-top{padding-block:7px}
#paperloop-inline-board.pl-off .pl-top [data-action=mode]:enabled,#paperloop-inline-board .pl-start:enabled {
 color:var(--pl-bg);background:var(--pl-accent);border-color:transparent
}
#paperloop-inline-board.pl-off .pl-top [data-action=mode]:enabled:hover,#paperloop-inline-board .pl-start:enabled:hover {
 background:color-mix(in srgb,var(--pl-accent) 86%,var(--pl-text))
}
#paperloop-inline-board .pl-agent-slot{flex:none;min-width:0}
#paperloop-inline-board #paperloop-agent-status{
 --pl-state:var(--pl-accent);width:calc(100% - 2 * var(--pl-gutter));
 margin:3px var(--pl-gutter) 6px;padding:6px 9px;color:var(--pl-state);
 background:color-mix(in srgb,var(--pl-state) 8%,var(--pl-bg));border:0;border-radius:7px;
 font-size:12px;display:flex;min-width:0;gap:8px
}
#paperloop-inline-board #paperloop-agent-status[data-attention=true]{--pl-state:var(--pl-warn)}
#paperloop-inline-board #paperloop-agent-status:hover{background:color-mix(in srgb,var(--pl-state) 15%,var(--pl-bg))}
#paperloop-inline-board #paperloop-agent-status:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
#paperloop-inline-board #paperloop-agent-status span:last-child:after{content:"  ›"}
#paperloop-inline-board .pl-agentInfo{align-items:stretch;flex-direction:column;gap:6px;margin:3px var(--pl-gutter) 7px;padding:11px 13px;
 background:var(--pl-fill);border:1px solid var(--pl-line);border-radius:8px;max-height:185px;overflow:auto}
#paperloop-inline-board .pl-detail{padding:0;flex-wrap:wrap;gap:8px}
#paperloop-inline-board .pl-agentInfo .pl-target{font-weight:600;font-size:13px;flex:1 1 110px}
#paperloop-inline-board .pl-hint,#paperloop-inline-board .pl-last{font-size:12px;line-height:1.6;color:var(--pl-quiet);overflow-wrap:anywhere}
#paperloop-inline-board .pl-stat{font-size:12px;display:inline-flex;gap:6px;align-items:baseline;color:var(--pl-quiet)}
#paperloop-inline-board .pl-stat+.pl-stat{border-inline-start:1px solid var(--pl-outline);padding-inline-start:10px}
#paperloop-inline-board .pl-stat strong{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--pl-text)}
#paperloop-inline-board .pl-stat[data-kind=pdf] strong{color:var(--pl-accent)}
#paperloop-inline-board .pl-stat[data-kind=pending] strong{color:var(--pl-warn)}
#paperloop-inline-board .pl-tools{justify-content:space-between;gap:6px 12px;flex-wrap:wrap;padding-block:6px 9px}
#paperloop-inline-board .pl-filters,#paperloop-inline-board .pl-controls,#paperloop-inline-board .pl-wordTools{display:flex;flex-wrap:wrap;gap:4px;align-items:center;min-width:0}
#paperloop-inline-board .pl-filters{margin-inline-start:-5px;gap:2px}
#paperloop-inline-board .pl-filters button{padding:4px 7px;color:var(--pl-quiet)}
#paperloop-inline-board .pl-filters button[aria-pressed=true]{color:var(--pl-accent);background:var(--pl-soft);font-weight:600}
#paperloop-inline-board .pl-filters small{font:inherit;font-size:11px;font-variant-numeric:tabular-nums}
#paperloop-inline-board .pl-wordTools{margin-inline-start:auto}
#paperloop-inline-board [data-action=change-word]{color:var(--pl-quiet);padding-inline:5px}
#paperloop-inline-board .pl-file{padding-block:0 9px;font-size:12px;color:var(--pl-quiet);gap:5px}
#paperloop-inline-board .pl-file svg{color:var(--pl-accent);width:13px;height:13px}
#paperloop-inline-board .pl-unmatched {color:var(--pl-warn);white-space:nowrap;flex:none}
#paperloop-inline-board .pl-list{flex:1 1 0%;overflow:auto;min-height:54px;scrollbar-width:thin;overscroll-behavior:contain}
#paperloop-inline-board .pl-row,#paperloop-inline-board .pl-columns{
 display:grid;grid-template-columns:12px minmax(32px,max-content) minmax(0,1fr) minmax(90px,19%) 87px;
 gap:10px;align-items:center;padding:11px var(--pl-gutter);border-bottom:1px solid var(--pl-line);
}
#paperloop-inline-board:not(.pl-linked) :is(.pl-row,.pl-columns){grid-template-columns:12px minmax(32px,max-content) minmax(0,1fr) minmax(96px,22%)}
#paperloop-inline-board:not(.pl-linked) .pl-usage{display:none}
#paperloop-inline-board .pl-columns{padding-block:6px;flex:none;color:var(--pl-quiet);font-size:11px;background:var(--pl-fill);border-top:1px solid var(--pl-line)}
#paperloop-inline-board .pl-row{user-select:none;touch-action:none;cursor:grab;position:relative;min-height:47px}
#paperloop-inline-board .pl-row:hover{background:var(--pl-fill)}
#paperloop-inline-board .pl-row[aria-selected=true]{background:var(--pl-soft)}
#paperloop-inline-board .pl-row[aria-selected=true]:before{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:var(--pl-accent)}
#paperloop-inline-board .pl-grip{color:color-mix(in srgb,var(--pl-text) 28%,var(--pl-bg));display:flex;align-items:center;justify-content:center}
#paperloop-inline-board .pl-row:is(:hover,[aria-selected=true]) .pl-grip{color:var(--pl-accent)}
#paperloop-inline-board .pl-title{font-size:13px;line-height:1.55;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#paperloop-inline-board .pl-row[aria-selected=true] .pl-title{font-weight:600}
#paperloop-inline-board .pl-num{color:var(--pl-accent);font:600 13px/1.5 'Cascadia Mono',Consolas,monospace;font-variant-numeric:tabular-nums}
#paperloop-inline-board .pl-meta,#paperloop-inline-board .pl-usage{font-size:12px;color:var(--pl-quiet)}
#paperloop-inline-board .pl-usage{font-variant-numeric:tabular-nums;white-space:nowrap}
#paperloop-inline-board .pl-usage[data-cited=true]{color:var(--pl-accent)}
#paperloop-inline-board .pl-row.pl-gray{cursor:default;touch-action:auto;color:var(--pl-dim)}
#paperloop-inline-board .pl-gray :is(.pl-num,.pl-meta,.pl-usage){color:var(--pl-dim)}
#paperloop-inline-board .pl-gray .pl-usage[data-cited=true]{color:var(--pl-warn)}
#paperloop-inline-board .pl-group{padding:7px var(--pl-gutter);font-size:12px;color:var(--pl-quiet);background:var(--pl-fill);border-block-end:1px solid var(--pl-line)}
#paperloop-inline-board .pl-dragging{background:var(--pl-hover);opacity:.6;cursor:grabbing}
#paperloop-inline-board .pl-before{box-shadow:inset 0 2px var(--pl-accent)}
#paperloop-inline-board .pl-after{box-shadow:inset 0 -2px var(--pl-accent)}
#paperloop-inline-board .pl-empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;margin:0;padding:clamp(20px,9vh,80px) 15px 20px;color:var(--pl-quiet);font-size:12px}
#paperloop-inline-board .pl-empty svg{width:30px;height:30px;color:var(--pl-accent);margin-bottom:4px}
#paperloop-inline-board .pl-empty strong{font-size:14px;font-weight:600;color:var(--pl-text)}
#paperloop-inline-board .pl-bottom{border-top:1px solid var(--pl-line);background:var(--pl-fill);justify-content:space-between;flex-wrap:wrap;gap:6px;padding-block:10px 5px}
#paperloop-inline-board .pl-controls{gap:6px}
#paperloop-inline-board .pl-count{font-size:12px;color:var(--pl-quiet);margin-right:auto;font-variant-numeric:tabular-nums}
#paperloop-inline-board .pl-controls [data-action=undo]{margin-inline-start:3px;background:transparent;border-color:transparent}
#paperloop-inline-board .pl-controls [data-action=gray][data-restore=true]{color:var(--pl-accent)}
#paperloop-inline-board .pl-status{font-size:11px;color:var(--pl-quiet);padding-block:1px 8px;overflow-wrap:anywhere;background:var(--pl-fill);min-height:24px}
#paperloop-inline-board .pl-status[data-kind=error]{color:var(--pl-warn)}
#paperloop-inline-board .pl-status[data-kind=saved]{color:var(--pl-accent)}
#paperloop-inline-board.pl-narrow {--pl-gutter:11px}
#paperloop-inline-board.pl-narrow :is(.pl-row,.pl-columns){grid-template-columns:10px 30px minmax(0,1fr) 80px;gap:3px 7px;padding-block:8px}
#paperloop-inline-board.pl-narrow:not(.pl-linked) :is(.pl-row,.pl-columns){grid-template-columns:10px 30px minmax(0,1fr)}
#paperloop-inline-board.pl-narrow .pl-columns .pl-meta {display:none}
#paperloop-inline-board.pl-narrow .pl-row .pl-meta{grid-row:2;grid-column:3;font-size:11px}
#paperloop-inline-board.pl-narrow .pl-row .pl-usage{grid-row:1/3;grid-column:4;font-size:11px}
#paperloop-inline-board.pl-narrow .pl-top{gap:4px}
#paperloop-inline-board.pl-narrow button{padding-inline:6px}
#paperloop-inline-board.pl-narrow .pl-controls{gap:4px}
#paperloop-inline-board.pl-small .pl-heading{display:none}
#paperloop-inline-board.pl-small .pl-brand{margin-inline-end:auto}
#paperloop-inline-board.pl-small .pl-top{flex-wrap:wrap}
#paperloop-inline-board.pl-small .pl-filters{gap:0}
#paperloop-inline-board.pl-small .pl-usage{font-size:11px}
#paperloop-inline-board.pl-small .pl-tools{gap:4px}
#paperloop-inline-board.pl-small .pl-controls{width:100%;justify-content:space-between}
#paperloop-inline-board.pl-small .pl-controls button{flex:1;padding-inline:3px;gap:3px}
#paperloop-inline-board.pl-small .pl-wordTools{margin-inline-start:0}
#paperloop-inline-board.pl-small .pl-heading{font-size:12px}
@media (forced-colors:active) {
 #paperloop-inline-board [aria-selected=true],#paperloop-inline-board [aria-pressed=true]{outline:2px solid Highlight;outline-offset:-2px}
}
`;
