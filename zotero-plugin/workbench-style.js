/* The toolbar lives in the main Zotero document. All rules are scoped to its
 * root and all assets ship inside the plugin. */
var PaperLoopWorkbenchIcons = {
 "brand": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"brand-mark\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"> <circle cx=\"12\" cy=\"12\" r=\"11\" fill=\"#111111\" /> <path d=\"M7.5 14.5c0-3.5 3-6.5 6.5-6.5 1.8 0 2.8 1 2.8 2.4 0 2.5-3.2 4.6-6.8 4.6-1.5 0-2.5-.8-2.5-2.1\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"1.8\" stroke-linecap=\"round\" /> <path d=\"M16.5 9.5c0 3.5-3 6.5-6.5 6.5\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"1.8\" stroke-linecap=\"round\" /> </svg>",
 "agent": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"#6e9fc5\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"> <path d=\"M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z\" /> </svg>",
 "chevron": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm trigger-chevron\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"> <polyline points=\"6 9 12 15 18 9\" /> </svg>",
 "search": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"> <circle cx=\"11\" cy=\"11\" r=\"7\" /> <line x1=\"20\" y1=\"20\" x2=\"16.2\" y2=\"16.2\" /> </svg>",
 "pause": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"> <rect x=\"6\" y=\"5\" width=\"4\" height=\"14\" rx=\"1\" /> <rect x=\"14\" y=\"5\" width=\"4\" height=\"14\" rx=\"1\" /> </svg>",
 "add": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"> <line x1=\"12\" y1=\"5\" x2=\"12\" y2=\"19\" /> <line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\" /> </svg>",
 "done": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"> <polyline points=\"20 6 9 17 4 12\" /> </svg>",
 "check": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"> <polyline points=\"20 6 9 17 4 12\" /> </svg>",
 "folder": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"#999999\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"> <path d=\"M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z\" /> </svg>",
 "cited": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"#5aa86a\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\" /><polyline points=\"8.5 12.5 11 15 15.5 9.5\" /></svg>",
 "uncited": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"#999999\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 3h9l4 4v14H6z\" /><polyline points=\"15 3 15 7 19 7\" /></svg>",
 "grip": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"icon icon-sm grip-icon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" aria-hidden=\"true\"> <circle cx=\"9\" cy=\"6\" r=\"1\" /><circle cx=\"15\" cy=\"6\" r=\"1\" /> <circle cx=\"9\" cy=\"12\" r=\"1\" /><circle cx=\"15\" cy=\"12\" r=\"1\" /> <circle cx=\"9\" cy=\"18\" r=\"1\" /><circle cx=\"15\" cy=\"18\" r=\"1\" /> </svg>"
};
var PaperLoopWorkbenchStyle = `
@font-face{font-family:"PL Caveat";src:url("__PL_ROOT__fonts/caveat.woff2") format("woff2");font-weight:400 700;font-display:swap}
@font-face{font-family:"PL Inter";src:url("__PL_ROOT__fonts/inter.woff2") format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"PL Newsreader";src:url("__PL_ROOT__fonts/newsreader.woff2") format("woff2");font-weight:100 900;font-display:swap}
#paperloop-inline-board button {border:none;background:none;color:inherit;font:inherit}
#paperloop-inline-board { --bg-paper: #ffffff; --bg-window: #fafafa; --bg-chip: #f7f7f7; --bg-slot: #f0f0f0; --ink-primary: #161616; --ink-strong: #111111; --ink-muted: #aaaaaa; --ink-caption: #999999; --ink-sub: #888888; --ink-light: #777777; --line-hair: #eeeeee; --line-uncited: #dddddd; --line-dash: #e5e5e5; --line-menu: #f3f3f3; --accent-ai: #6e9fc5; --accent-connected: #5cbf6a; --accent-check: #5aa86a; --accent-pill-bg: #e9f4ff; --accent-pill-text: #5b7e9e; --accent-cited: #6f9ec2; --radius-sm: 4px; --radius-md: 6px; --radius-menu: 7px; --radius-lg: 10px; --shadow-window: 0 20px 45px rgba(0, 0, 0, 0.06); --shadow-menu: 0 4px 14px rgba(0, 0, 0, 0.04), 0 1px 3px #f3f3f3; --shadow-drag: 0 8px 20px #e5e5e5; --font-sans: 'PL Inter','Noto Sans SC','Microsoft YaHei UI',system-ui,sans-serif; --font-hand: 'PL Caveat','Segoe Print',cursive; --font-serif: 'PL Newsreader', Georgia, serif; }
#paperloop-inline-board * { box-sizing: border-box; margin: 0; padding: 0; }
#paperloop-inline-board .icon { width: 14px; height: 14px; flex-shrink: 0; display: inline-block; vertical-align: middle; }
#paperloop-inline-board .icon-sm { width: 12px; height: 12px; }
#paperloop-inline-board .icon-lg { width: 16px; height: 16px; }
#paperloop-inline-board .pane-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; background: var(--bg-paper); border-bottom: 1px solid var(--line-hair); flex-wrap: wrap; }
#paperloop-inline-board .header-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
#paperloop-inline-board .brand { display: inline-flex; align-items: center; gap: 7px; user-select: none; }
#paperloop-inline-board .brand-mark { width: 20px; height: 20px; flex-shrink: 0; }
#paperloop-inline-board .brand-title { font-family: var(--font-hand); font-size: 24px; font-weight: 700; line-height: 1; color: var(--ink-primary); letter-spacing: -0.2px; transform: translateY(-1px); }
#paperloop-inline-board .agent-trigger { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; background: var(--bg-chip); border: 1px solid var(--line-hair); border-radius: var(--radius-md); color: var(--ink-primary); font-size: 12px; font-family: inherit; cursor: pointer; transition: border-color 150ms ease, background 150ms ease; }
#paperloop-inline-board .agent-trigger:hover { border-color: var(--line-uncited); }
#paperloop-inline-board .agent-trigger[aria-expanded="true"] { background: var(--bg-paper); border-color: var(--accent-cited); }
#paperloop-inline-board .status-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent-connected); flex-shrink: 0; }
#paperloop-inline-board .status-dot.paused { background: var(--ink-muted); }
#paperloop-inline-board .trigger-chevron { color: var(--ink-caption); transition: transform 180ms ease; }
#paperloop-inline-board .agent-trigger[aria-expanded="true"] .trigger-chevron { transform: rotate(180deg); }
#paperloop-inline-board .header-right { display: flex; align-items: center; gap: 6px; }
#paperloop-inline-board .btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 28px; padding: 0 10px; border-radius: var(--radius-md); border: 1px solid var(--line-hair); background: var(--bg-paper); color: var(--ink-primary); font-size: 12px; font-family: inherit; cursor: pointer; white-space: nowrap; transition: border-color 150ms ease, background 150ms ease, transform 120ms ease; }
#paperloop-inline-board .btn:hover { border-color: var(--line-uncited); background: var(--bg-window); }
#paperloop-inline-board .btn:active { transform: scale(0.98); }
#paperloop-inline-board .btn-primary { background: var(--ink-strong); border-color: var(--ink-strong); color: #ffffff; }
#paperloop-inline-board .btn-primary:hover { background: #2a2a2a; border-color: #2a2a2a; }
#paperloop-inline-board .btn-pill-blue { background: var(--accent-pill-bg); border-color: transparent; color: var(--accent-pill-text); border-radius: 999px; }
#paperloop-inline-board .btn-pill-blue:hover { background: #dceeff; border-color: transparent; }
#paperloop-inline-board .search-box { position: relative; display: flex; align-items: center; }
#paperloop-inline-board .search-box .icon { position: absolute; left: 8px; color: var(--ink-caption); pointer-events: none; }
#paperloop-inline-board .search-input { width: 150px; height: 28px; padding: 0 8px 0 26px; border: 1px solid var(--line-hair); border-radius: var(--radius-md); background: var(--bg-window); color: var(--ink-primary); font-size: 12px; font-family: inherit; outline: none; transition: width 180ms ease, border-color 150ms ease, background 150ms ease; }
#paperloop-inline-board .search-input::placeholder { color: var(--ink-caption); }
#paperloop-inline-board .search-input:focus { width: 190px; background: var(--bg-paper); border-color: var(--line-uncited); }
#paperloop-inline-board .agent-panel-wrap { background: var(--bg-window); border-bottom: 1px solid var(--line-hair); padding: 12px 14px; transform-origin: top left; animation: paperloopMenuOpen 220ms cubic-bezier(0.2, 0.8, 0.2, 1); }
#paperloop-inline-board .agent-panel-wrap.collapsed { display: none; }
#paperloop-inline-board .agent-menu-card { background: var(--bg-paper); border: 1px solid var(--line-hair); border-radius: var(--radius-menu); box-shadow: var(--shadow-menu); overflow: hidden; }
#paperloop-inline-board .menu-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-bottom: 1px solid var(--line-hair); flex-wrap: wrap; }
#paperloop-inline-board .conn-info { display: flex; align-items: center; gap: 8px; font-size: 12px; }
#paperloop-inline-board .conn-label { color: var(--ink-primary); font-weight: 500; }
#paperloop-inline-board .conn-sub { color: var(--ink-caption); font-size: 11px; }
#paperloop-inline-board .menu-controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
#paperloop-inline-board .segmented { display: inline-flex; background: var(--bg-chip); border: 1px solid var(--line-hair); border-radius: var(--radius-md); padding: 2px; }
#paperloop-inline-board .seg-btn { border: none; background: transparent; color: var(--ink-sub); font-size: 11px; font-family: inherit; padding: 3px 8px; border-radius: 4px; cursor: pointer; transition: background 140ms ease, color 140ms ease; }
#paperloop-inline-board .seg-btn.active { background: var(--bg-paper); color: var(--ink-primary); font-weight: 500; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05); }
#paperloop-inline-board .menu-grid { display: grid; grid-template-columns: 1fr 1.25fr; }
#paperloop-inline-board .menu-section { padding: 10px 12px; }
#paperloop-inline-board .menu-section + .menu-section { border-left: 1px solid var(--line-hair); }
#paperloop-inline-board .section-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
#paperloop-inline-board .section-title { font-size: 11px; font-weight: 500; color: var(--ink-caption); letter-spacing: 0.2px; }
#paperloop-inline-board .link-action { display: inline-flex; align-items: center; gap: 3px; border: none; background: none; color: var(--accent-pill-text); font-size: 11px; font-family: inherit; cursor: pointer; padding: 2px 4px; border-radius: 4px; transition: background 140ms ease; }
#paperloop-inline-board .link-action:hover { background: var(--accent-pill-bg); }
#paperloop-inline-board .collection-list { display: flex; flex-direction: column; gap: 4px; }
#paperloop-inline-board .collection-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border-radius: var(--radius-md); background: var(--bg-window); border: 1px solid transparent; transition: border-color 140ms ease, background 140ms ease; }
#paperloop-inline-board .collection-row:hover { border-color: var(--line-hair); background: var(--bg-paper); }
#paperloop-inline-board .col-name-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }
#paperloop-inline-board .col-name { font-size: 12px; color: var(--ink-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#paperloop-inline-board .col-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
#paperloop-inline-board .default-btn { font-size: 10px; padding: 2px 6px; border-radius: 999px; border: 1px solid var(--line-hair); background: var(--bg-paper); color: var(--ink-caption); cursor: pointer; font-family: inherit; transition: all 140ms ease; }
#paperloop-inline-board .default-btn:hover { border-color: var(--line-uncited); color: var(--ink-primary); }
#paperloop-inline-board .default-btn.is-default { background: var(--accent-pill-bg); border-color: transparent; color: var(--accent-pill-text); font-weight: 500; }
#paperloop-inline-board .switch { position: relative; width: 28px; height: 16px; border-radius: 999px; background: #e2e2e2; border: none; cursor: pointer; transition: background 160ms ease; flex-shrink: 0; }
#paperloop-inline-board .switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #ffffff; transition: transform 160ms ease; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12); }
#paperloop-inline-board .switch[aria-checked="true"] { background: var(--ink-strong); }
#paperloop-inline-board .switch[aria-checked="true"]::after { transform: translateX(12px); }
#paperloop-inline-board .task-list { display: flex; flex-direction: column; gap: 6px; }
#paperloop-inline-board .task-card { padding: 8px 10px; background: var(--bg-paper); border: 1px solid var(--line-hair); border-radius: var(--radius-md); transition: border-color 150ms ease, transform 150ms ease; }
#paperloop-inline-board .task-card:hover { border-color: var(--line-uncited); }
#paperloop-inline-board .task-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 10px; color: var(--ink-caption); margin-bottom: 4px; }
#paperloop-inline-board .task-status { display: inline-flex; align-items: center; gap: 4px; font-weight: 500; }
#paperloop-inline-board .task-status.done { color: var(--accent-check); }
#paperloop-inline-board .task-status.running { color: var(--accent-ai); }
#paperloop-inline-board .task-title { font-size: 12px; color: var(--ink-primary); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 5px; }
#paperloop-inline-board .task-bottom { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
#paperloop-inline-board .task-desc { font-size: 11px; color: var(--ink-caption); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#paperloop-inline-board .badge-row { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; }
#paperloop-inline-board .source-badge { font-size: 10px; padding: 1px 5px; border-radius: var(--radius-sm); border: 1px solid var(--line-hair); background: var(--bg-window); color: var(--ink-sub); }
#paperloop-inline-board .list-area { flex: 1; display: flex; flex-direction: column; background: var(--bg-paper); }
#paperloop-inline-board .list-header { display: grid; grid-template-columns: 54px minmax(0, 1fr) 110px 56px 72px; align-items: center; gap: 8px; padding: 7px 14px; border-bottom: 1px solid var(--line-hair); background: var(--bg-window); font-size: 11px; color: var(--ink-caption); user-select: none; }
#paperloop-inline-board .paper-list { list-style: none; padding: 6px 10px 14px; display: flex; flex-direction: column; gap: 4px; }
#paperloop-inline-board .paper-row { display: grid; grid-template-columns: 54px minmax(0, 1fr) 110px 56px 72px; align-items: center; gap: 8px; padding: 8px 6px; border-radius: var(--radius-md); border: 1px solid transparent; background: var(--bg-paper); cursor: grab; transition: border-color 150ms ease, background 150ms ease, box-shadow 150ms ease, opacity 150ms ease; }
#paperloop-inline-board .paper-row:hover { background: var(--bg-window); border-color: var(--line-hair); }
#paperloop-inline-board .paper-row.is-cited { border-left: 2px solid var(--accent-cited); padding-left: 5px; }
#paperloop-inline-board .paper-row.is-grayed { opacity: 0.55; }
#paperloop-inline-board .paper-row.is-grayed .paper-title { color: var(--ink-sub); }
#paperloop-inline-board .paper-row.dragging { opacity: 0.92; background: var(--bg-paper); border-color: var(--line-uncited); box-shadow: var(--shadow-drag); cursor: grabbing; }
#paperloop-inline-board .paper-row.drop-target { background: var(--bg-slot); border: 1.5px dashed var(--line-dash); }
#paperloop-inline-board .col-order { display: flex; align-items: center; gap: 6px; color: var(--ink-caption); font-variant-numeric: tabular-nums; font-size: 11px; }
#paperloop-inline-board .grip-icon { color: var(--ink-muted); cursor: grab; }
#paperloop-inline-board .col-title { display: flex; align-items: center; gap: 7px; min-width: 0; }
#paperloop-inline-board .cite-indicator { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; flex-shrink: 0; }
#paperloop-inline-board .paper-title { font-size: 12.5px; color: var(--ink-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#paperloop-inline-board .col-source { font-size: 11px; color: var(--ink-caption); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#paperloop-inline-board .col-year { font-size: 11px; color: var(--ink-caption); font-variant-numeric: tabular-nums; }
#paperloop-inline-board .col-state { display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
#paperloop-inline-board .state-tag { font-size: 10px; padding: 2px 6px; border-radius: 999px; border: 1px solid var(--line-hair); background: var(--bg-paper); color: var(--ink-sub); cursor: pointer; font-family: inherit; transition: all 140ms ease; }
#paperloop-inline-board .state-tag.cited { border-color: var(--accent-cited); color: var(--accent-cited); background: #f5faff; }
#paperloop-inline-board .state-tag.grayed { border-color: var(--line-hair); color: var(--ink-muted); background: var(--bg-chip); }
#paperloop-inline-board .pane-footer { position: sticky; bottom: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 14px; background: var(--bg-paper); border-top: 1px solid var(--line-hair); flex-wrap: wrap; }
#paperloop-inline-board .word-status { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--ink-primary); }
#paperloop-inline-board .word-mark { font-family: var(--font-serif); font-size: 16px; font-weight: 600; line-height: 1; color: var(--ink-strong); }
#paperloop-inline-board .word-doc { color: var(--ink-caption); font-size: 11px; max-width: 140px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#paperloop-inline-board .filter-group { display: inline-flex; align-items: center; gap: 4px; background: var(--bg-chip); padding: 2px; border-radius: var(--radius-md); border: 1px solid var(--line-hair); }
#paperloop-inline-board .filter-btn { border: none; background: transparent; color: var(--ink-sub); font-size: 11px; font-family: inherit; padding: 4px 8px; border-radius: 4px; cursor: pointer; transition: background 140ms ease, color 140ms ease; }
#paperloop-inline-board .filter-btn:hover { color: var(--ink-primary); }
#paperloop-inline-board .filter-btn.active { background: var(--bg-paper); color: var(--ink-primary); font-weight: 500; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05); }
#paperloop-inline-board .footer-actions { display: flex; align-items: center; gap: 6px; }



#paperloop-inline-board {
 display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;position:relative;box-sizing:border-box;flex:1;
 background:var(--bg-paper);color:var(--ink-primary);font:13px/1.45 var(--font-sans);
 --ink-caption:#707070;--ink-muted:#767676;--ink-sub:#666;--accent-pill-text:#406e95;
}
#paperloop-inline-board.pl-off{flex:0 1 auto;order:-1;max-height:70%}
#paperloop-inline-board [hidden]{display:none!important}
#paperloop-inline-board :is(button,input,select){box-sizing:border-box;min-width:0;max-width:100%;font-family:inherit}
#paperloop-inline-board button{appearance:none;min-height:0;max-height:none;line-height:1.4;white-space:nowrap}
#paperloop-inline-board button:not(:disabled){cursor:pointer}
#paperloop-inline-board button:disabled:not(.is-default){opacity:.5;cursor:default}
#paperloop-inline-board :is(button,input,select,[tabindex]):focus-visible{outline:2px solid var(--accent-ai);outline-offset:1px}
#paperloop-inline-board :is(.pl-list,.task-list,.menu-section,.menu-grid,.col-name-wrap,.col-name,.col-title,.task-card,.list-area,.task-bottom,.conn-info,.collection-list,.menu-controls){min-width:0;min-height:0}
#paperloop-inline-board :is(.menu-controls,.header-right,.footer-actions,.section-head,.conn-info){flex-wrap:wrap}
#paperloop-inline-board .menu-grid{grid-template-columns:minmax(0,1fr) minmax(0,1.25fr)}
#paperloop-inline-board .agent-panel-wrap{flex:0 1 auto;min-height:0;max-height:58%;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
#paperloop-inline-board.pl-off .agent-panel-wrap{max-height:none}
#paperloop-inline-board .list-area{flex:1 1 110px}
#paperloop-inline-board .pl-list{flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;outline-offset:-2px;user-select:none;touch-action:pan-y}
#paperloop-inline-board .collection-list{max-height:192px;overflow:auto;scrollbar-width:thin}
#paperloop-inline-board .pl-row{position:relative;flex:none;touch-action:none}
#paperloop-inline-board .pl-row[aria-selected=true]{background:var(--accent-pill-bg);border-color:var(--accent-ai)}
#paperloop-inline-board .pl-row.pl-before::before,#paperloop-inline-board .pl-row.pl-after::after{content:"";position:absolute;inset-inline:2px;height:2px;background:var(--accent-ai);border-radius:1px}
#paperloop-inline-board .pl-before::before{top:-4px}
#paperloop-inline-board .pl-after::after{bottom:-4px}
#paperloop-inline-board .pl-dragging{opacity:.5;cursor:grabbing}
#paperloop-inline-board .pl-gray,#paperloop-inline-board .state-tag{cursor:default}
#paperloop-inline-board .pl-group{font-size:11px;color:var(--ink-sub);padding:9px 8px 3px;border-top:1px dashed var(--line-dash)}
#paperloop-inline-board .pl-empty{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;padding:30px 8px;color:var(--ink-caption);font-size:12px}
#paperloop-inline-board .pl-empty strong{color:var(--ink-primary)}
#paperloop-inline-board .pl-empty svg{width:24px;height:24px}
#paperloop-inline-board .pl-grip{width:12px;display:flex;align-items:center}
#paperloop-inline-board .pl-num{font-variant-numeric:tabular-nums}
#paperloop-inline-board .pl-usage{white-space:nowrap}
#paperloop-inline-board .pl-usage.cited{color:var(--accent-pill-text)}
#paperloop-inline-board .word-status{min-width:0;max-width:100%}
#paperloop-inline-board .pl-controls{gap:5px}
#paperloop-inline-board .pl-controls .btn{padding-inline:8px}
#paperloop-inline-board .pl-controls :is([data-action=up],[data-action=down]) span{display:none}
#paperloop-inline-board .filter-btn small{font-size:10px;padding-inline-start:4px;font-variant-numeric:tabular-nums}
#paperloop-inline-board .pl-status{padding:5px 14px;background:var(--bg-window);font-size:11px;color:var(--ink-caption);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;flex:none}
#paperloop-inline-board :is(.pl-status[data-kind=error],.pl-error){color:#b34a2b}
#paperloop-inline-board .pl-error{padding:4px 12px;font-size:12px}
#paperloop-inline-board .pl-note{font-size:12px;line-height:1.6;color:var(--ink-caption);overflow-wrap:anywhere}
#paperloop-inline-board .pl-connect{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 12px;border-top:1px solid var(--line-hair);font-size:12px}
#paperloop-inline-board .pl-connect .pl-note{flex:1 1 150px}
#paperloop-inline-board .pl-connect .link-action{margin-inline-start:auto}
#paperloop-inline-board .pl-picker{display:flex;gap:6px;width:100%;align-items:center}
#paperloop-inline-board .pl-picker select{flex:1;height:28px;background:var(--bg-paper);color:var(--ink-primary);border:1px solid var(--line-uncited);border-radius:6px;font-size:12px}
#paperloop-inline-board .pl-code{font:600 15px/1.4 monospace;letter-spacing:.12em;user-select:all}
#paperloop-inline-board .pl-hint{margin:6px 0 0;font-size:11px;color:var(--ink-caption)}
#paperloop-inline-board .pl-stage{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
#paperloop-inline-board .status-dot.off{background:var(--line-uncited);box-shadow:none}
#paperloop-inline-board .status-dot.paused{background:#cd913d;box-shadow:none}
#paperloop-inline-board .btn-primary{background:var(--ink-strong);color:var(--bg-paper)}
#paperloop-inline-board .btn-primary:hover{background:var(--ink-primary)}
#paperloop-inline-board .link-action{line-height:1.5}
#paperloop-inline-board button.task-card{text-align:start;display:block;height:auto!important;min-height:78px;max-height:none;flex:none;min-width:0;width:100%;white-space:normal;font:inherit;color:inherit}
#paperloop-inline-board .task-card .task-title{display:block;line-height:1.45}
#paperloop-inline-board .task-card .task-top,#paperloop-inline-board .task-card .task-bottom{min-height:16px}
#paperloop-inline-board .task-list{display:grid;grid-template-columns:minmax(0,1fr);grid-auto-rows:max-content}
#paperloop-inline-board .menu-section{overflow:hidden}
#paperloop-inline-board .pl-picker:not([hidden]){margin-top:8px}
#paperloop-inline-board .task-card .task-desc{min-width:0}
#paperloop-inline-board .task-card .badge-row{flex:none}
#paperloop-inline-board .task-status.done{color:#317b48}
#paperloop-inline-board .col-name{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
#paperloop-inline-board .col-actions{flex:none}
#paperloop-inline-board .pl-unmatched{font-size:11px;color:var(--ink-caption)}
#paperloop-inline-board .switch{height:16px}
#paperloop-inline-board .switch:before{content:"";position:absolute;inset:-5px -3px}
#paperloop-inline-board.pl-narrow .menu-grid{grid-template-columns:minmax(0,1fr)}
#paperloop-inline-board.pl-narrow .menu-section+.menu-section{border-left:none;border-top:1px solid var(--line-hair)}
#paperloop-inline-board.pl-narrow :is(.list-header,.paper-row){grid-template-columns:46px minmax(0,1fr) 46px 70px}
#paperloop-inline-board.pl-narrow :is(.col-source,.word-doc){display:none}
#paperloop-inline-board.pl-narrow .search-input{width:120px}
#paperloop-inline-board.pl-small :is(.pane-header,.pane-footer,.agent-panel-wrap,.menu-section){padding:8px;gap:7px}
#paperloop-inline-board.pl-small .menu-controls{gap:5px}
#paperloop-inline-board.pl-small :is(.seg-btn,.filter-btn){padding:4px 6px}
#paperloop-inline-board.pl-small .header-right{flex:1 1 100%;gap:4px}
#paperloop-inline-board.pl-small .search-box{flex:1 1 86px;min-width:76px}
#paperloop-inline-board.pl-small .search-input{width:100%}
#paperloop-inline-board.pl-small .btn{padding-inline:7px;font-size:11px}
#paperloop-inline-board.pl-small :is(.list-header,.paper-row){grid-template-columns:40px minmax(0,1fr) 63px;gap:5px}
#paperloop-inline-board.pl-small .col-year{display:none}
#paperloop-inline-board:not(.pl-linked) :is(.pl-columns,.pl-row){grid-template-columns:54px minmax(0,1fr) 110px 56px}
#paperloop-inline-board:not(.pl-linked) .col-state{display:none}
#paperloop-inline-board.pl-narrow:not(.pl-linked) :is(.pl-columns,.pl-row){grid-template-columns:46px minmax(0,1fr) 48px}
#paperloop-inline-board.pl-small:not(.pl-linked) :is(.pl-columns,.pl-row){grid-template-columns:40px minmax(0,1fr)}
@media (prefers-color-scheme:dark){
 #paperloop-inline-board{--bg-paper:#222325;--bg-window:#1b1c1e;--bg-chip:#303134;--bg-slot:#383838;--ink-primary:#ededed;--ink-strong:#fff;--ink-muted:#aaa;--ink-caption:#b5b5b5;--ink-sub:#bdbdbd;--ink-light:#bdbdbd;--line-hair:#38393b;--line-uncited:#525355;--line-dash:#444;--line-menu:#333;--accent-pill-bg:#263d51;--accent-pill-text:#b4d9fa;--shadow-menu:0 2px 12px #10101033}
 #paperloop-inline-board .switch{background:#555}
 #paperloop-inline-board .switch[aria-checked=true]{background:var(--accent-ai)}
 #paperloop-inline-board :is(.state-tag.cited,.btn-pill-blue:hover){background:var(--accent-pill-bg)}
 #paperloop-inline-board .task-status.done{color:#84d49a}
 #paperloop-inline-board :is(.pl-error,.pl-status[data-kind=error]){color:#ffa68d}
 #paperloop-inline-board .brand-mark{filter:invert(1)}
}
@keyframes paperloopMenuOpen{from{opacity:0;transform:translateY(-4px) scale(.99)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){#paperloop-inline-board *,#paperloop-inline-board *::after{animation:none!important;transition:none!important}}
`;
