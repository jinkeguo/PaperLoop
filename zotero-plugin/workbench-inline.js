/* Collection-scoped ordering inside Zotero's middle pane. Keep Zotero's native
 * item tree mounted so the library and reader preserve their own selection. */
var PaperLoopWorkbenchInline = class {
 constructor(board, win) {
  this.board=board;this.win=win;this.pane=win.ZoteroPane;this.doc=win.document;
  this.enabled=Zotero.Prefs.get('paperloop.workbench.inline.enabled')!==false;
  this.state={rows:[],word:null};this.history=[];this.items=new Map();this.visible=new Set();
  this.pref=null;this.busy=false;this.closed=false;this.dirty=true;this.selected=null;this.drag=null;
  this.filter='all';this.filters={};this.buttons={};
  this.native=this.doc.getElementById('zotero-items-pane');
  if(!this.native)throw new Error('未找到 Zotero 文献列表');
  this.nativeHidden=this.native.hidden;
  this.nativeDisplay={value:this.native.style.getPropertyValue('display'),priority:this.native.style.getPropertyPriority('display')};
  const el=(tag,cls,parent,text)=>this.element(tag,cls,parent,text);
  this.root=el('section','pl-off');this.root.id='paperloop-inline-board';
  this.root.setAttribute('aria-label','PaperLoop 文献编排');
  this.style=el('style','',this.root,PaperLoopWorkbenchStyle);
  this.top=el('div','pl-top',this.root);
  const brand=el('span','pl-brand',this.top,'Paper');el('b','',brand,'Loop');
  this.heading=el('strong','pl-heading',this.top);
  const button=(id,text,icon,parent,fn,title)=>{
   const b=el('button','',parent);b.type='button';b.dataset.action=id;
   if(icon)this.icon(b,icon);
   b.labelEl=el('span','',b,text);b.title=title||text;
   b.addEventListener('click',fn);this.buttons[id]=b;return b;
  };
  const agent=button('agent','Agent','agent',this.top,()=>this.toggleAgent(),'查看收藏任务与配对状态');
  this.icon(agent,'chevron');
  agent.setAttribute('aria-expanded','false');agent.setAttribute('aria-controls','paperloop-agent-details');
  button('mode','结束编排',null,this.top,()=>this.run(()=>{
   this.enabled=!this.enabled;Zotero.Prefs.set('paperloop.workbench.inline.enabled',this.enabled);
   this.applyVisibility();if(this.enabled)this.list.focus();
  }));
  this.agentSlot=el('div','pl-agent-slot',this.root);this.agentSlot.id='paperloop-agent-slot';
  this.agentInfo=el('section','pl-agentInfo',this.root);
  this.agentInfo.id='paperloop-agent-details';this.agentInfo.hidden=true;
  this.agentInfo.setAttribute('aria-label','Agent 文献收藏');
  const detail=el('div','pl-detail',this.agentInfo);
  this.agentTarget=el('strong','pl-target',detail);
  const start=button('configure','开始配对','link',detail,()=>{
   const api=Zotero.PaperLoopAgent;
   if(!api?.registered)return;
   try{api.configure(this.win);}catch(e){this.win.alert(e.message);}
   this.updateAgent();
  });
  start.className='pl-start';
  this.stats=el('div','pl-detail',this.agentInfo);
  this.statValues={};
  for(const [kind,name] of [['pdf','已有全文'],['metadata','仅题录'],['pending','待处理'],['queued','排队中']]){
   const stat=el('span','pl-stat',this.stats);stat.dataset.kind=kind;
   this.statValues[kind]=el('strong','',stat,'0');el('span','',stat,name);
  }
  this.agentHint=el('div','pl-hint',this.agentInfo);
  this.agentLast=el('div','pl-last',this.agentInfo);
  this.tools=el('div','pl-tools',this.root);
  const filters=el('div','pl-filters',this.tools);
  filters.setAttribute('role','group');filters.setAttribute('aria-label','筛选编排列表');
  for(const [key,label] of [['all','全部'],['cited','已引用'],['uncited','未引用'],['gray','已灰置']]){
   const b=el('button','',filters,label);b.type='button';b.dataset.filter=key;
   b.counter=el('small','',b);b.addEventListener('click',()=>this.setFilter(key));this.filters[key]=b;
  }
  const wordTools=el('div','pl-wordTools',this.tools);
  button('word','关联 Word','word',wordTools,()=>this.run(()=>this.readWord(!this.state.word)));
  button('change-word','更换',null,wordTools,()=>this.run(()=>this.readWord(true)),'选择其他 Word 文档');
  this.file=el('div','pl-file',this.root);this.icon(this.file,'link');
  this.filename=el('span','pl-filename',this.file);
  this.unmatched=el('span','pl-unmatched',this.file);
  this.columns=el('div','pl-columns',this.root);
  for(const [t,c] of [['',''],['编号',''],['标题',''],['作者 / 年份','pl-meta'],['Word 引文','pl-usage']])el('span',c,this.columns,t);
  this.list=el('div','pl-list',this.root);this.list.setAttribute('role','listbox');
  this.list.setAttribute('aria-label','当前分类文献');this.list.tabIndex=0;
  this.bottom=el('div','pl-bottom',this.root);this.count=el('span','pl-count',this.bottom);
  const controls=el('div','pl-controls',this.bottom);
  button('up','上移','up',controls,()=>this.run(()=>this.shift(-1)),'上移选中文献 (Alt + ↑)');
  button('down','下移','down',controls,()=>this.run(()=>this.shift(1)),'下移选中文献 (Alt + ↓)');
  button('gray','灰置','remove',controls,()=>this.run(()=>this.toggleGray()));
  button('undo','撤销','undo',controls,()=>this.run(()=>this.undo()),'撤销上一次编排');
  this.status=el('div','pl-status',this.root);this.status.setAttribute('role','status');
  this.native.after(this.root);
  this.list.addEventListener('click',e=>{
   if(this.suppressClick){this.suppressClick=false;return;}
   const row=e.target.closest('[data-id]');if(row&&row.dataset.id!==this.selected)this.select(row.dataset.id);
  });
  this.list.addEventListener('dblclick',e=>{
   const id=e.target.closest('[data-id]')?.dataset.id;
   const item=this.items.get(id);if(item&&!this.busy)this.pane.onItemTreeActivate(e,[item]);
  });
  this.list.addEventListener('keydown',e=>this.keydown(e));
  this.list.addEventListener('pointerdown',e=>this.pointerDown(e));
  this.list.addEventListener('pointermove',e=>this.pointerMove(e));
  this.list.addEventListener('pointerup',e=>this.pointerUp(e));
  this.list.addEventListener('pointercancel',()=>this.cancelDrag());
  this.list.addEventListener('lostpointercapture',()=>this.cancelDrag());
  this.observerID=Zotero.Notifier.registerObserver({notify:()=>{this.dirty=true;}},['item','collection','collection-item'],'paperloop-inline');
  this.resize=new win.ResizeObserver(()=>{
   const w=this.root.clientWidth;
   this.root.classList.toggle('pl-narrow',w<575);this.root.classList.toggle('pl-small',w<455);
  });
  this.resize.observe(this.root);
  this.timer=win.setInterval(()=>{this.sync().catch(e=>this.error(e));},350);
  this.sync().catch(e=>this.error(e));
 }
 element(tag,cls,parent,text){
  const n=this.doc.createElementNS('http://www.w3.org/1999/xhtml',tag);
  if(cls)n.className=cls;if(text!=null)n.textContent=text;if(parent)parent.append(n);
  return n;
 }
 icon(parent,name){
  const paths={
   agent:'M12 2v4m-5 0h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3ZM9 12v2m6-2v2M1 11v4m22-4v4',
   chevron:'m6 9 6 6 6-6',word:'M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm7 0v6h6M8 12l1.7 6 2.1-4.5L14 18l1.8-6',
   link:'M9 15l6-6m-6 1L6 13a4 4 0 1 0 5 6l3-3m-4-8 3-3a4 4 0 1 1 6 6l-3 3',
   up:'M12 20V4M5 11l7-7 7 7',down:'M12 4v16m-7-7 7 7 7-7',
   remove:'M5 12h14M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0',restore:'M5 12h14m-7-7v14M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0',
   undo:'M8 4l-6 6 6 6M2 10h12a7 7 0 0 1 7 7v2',
   grip:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
   papers:'M7 3h12a1 1 0 0 1 1 1v13H7zM3 7v14h13M10 8h7m-7 4h4'
  };
  const ns='http://www.w3.org/2000/svg',svg=this.doc.createElementNS(ns,'svg'),path=this.doc.createElementNS(ns,'path');
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':name==='grip'?'3.6':'1.8','aria-hidden':'true'}))svg.setAttribute(k,v);
  path.setAttribute('d',paths[name]);svg.append(path);parent.append(svg);return svg;
 }
 label(id,text,title){
  const b=this.buttons[id];if(b.labelEl.textContent!==text)b.labelEl.textContent=text;
  if(title&&b.title!==title)b.title=title;
 }
 toggleAgent(){
  this.agentInfo.hidden=!this.agentInfo.hidden;
  this.buttons.agent.setAttribute('aria-expanded',String(!this.agentInfo.hidden));
  this.updateAgent();
 }
 updateAgent(){
  const api=Zotero.PaperLoopAgent;
  this.buttons.agent.hidden=!api?.registered;
  if(!api?.registered){this.agentInfo.hidden=true;this.buttons.agent.setAttribute('aria-expanded','false');return;}
  const s=api.active(),connected=!!s?.publicKey;
  this.label('agent',s?'任务概览':'Agent',s?'查看收藏任务和 PDF 状态':'查看 Agent 收藏和配对方式');
  if(this.agentInfo.hidden)return;
  const view=api.describe(s);
  let selected=[];
  if(!s){try{selected=api.selectedCollections(this.win);}catch(_){/* the collection view is changing */}}
  this.buttons.configure.hidden=!!s&&!!this.agentSlot.firstChild;
  const target=s?(s.grants.size>1?'默认分类 · ':'收藏到 · ')+s.collectionName:
   selected.length?selected[0].name+(selected.length>1?' 等 '+selected.length+' 个分类':''):'在左侧选择收藏分类';
  const stamp=[target,view.hint,this.buttons.configure.hidden,s?.jobs.size,s?.lastClaimedJobID,...(s?[...s.jobs.values()].map(j=>j.state):[])].join('|');
  if(stamp===this.agentStamp)return;
  this.agentStamp=stamp;
  this.agentTarget.textContent=target;this.agentTarget.title=target;
  this.label('configure',s?view.action:'开始配对',s?view.action:'为选中的分类生成配对码');
  this.buttons.configure.disabled=!s&&!selected.length;
  this.agentHint.textContent=s?view.hint:'配对常用浏览器后，可让本机 Agent 收藏知网、ScienceDirect 文献并下载可访问的 PDF。';
  const rows=s?[...s.jobs.values()].filter(j=>j.state!=='cancelled'):[];
  this.stats.hidden=!connected;this.agentLast.hidden=!connected||rows.length===0;
  if(!connected)return;
  const totals={pdf:0,metadata:0,pending:0,queued:0};
  for(const job of rows){
   if(job.state==='saved'&&job.hasPDF)totals.pdf++;
   else if(job.state==='metadata_only')totals.metadata++;
   else if(job.state==='queued')totals.queued++;
   else if(job.state!=='running')totals.pending++;
  }
  for(const [kind,count] of Object.entries(totals))this.statValues[kind].textContent=String(count);
  const last=s.jobs.get(s.lastClaimedJobID);
  const states={running:'正在收藏',saved:'PDF 已保存',metadata_only:'已存题录，缺少 PDF',failed:'任务失败',unrecognized:'未识别文献',queued:'正在排队',uncertain:'请核对保存结果',login_required:'等待网站登录',verification_required:'等待网站验证',access_denied:'访问受限',page_changed:'论文页已变化'};
  if(last&&states[last.state]){
   const name=s.grants.get(last.collectionKey)?.collectionName;
   this.agentLast.textContent='最近任务 · '+(last.site==='cnki'?'知网':'ScienceDirect')+(name?' · '+name:'')+' · '+states[last.state];
  }else this.agentLast.hidden=true;
 }
 context(){
  const view=this.pane?.itemsView;
  if(!view)return null;
  // Zotero 10 can display several collections together. An order belongs to
  // just one scope, and the old single-selection getters can throw on multi-select.
  const rows=view.collectionTreeRows??[view.collectionTreeRow];
  if(rows.length!==1)return null;
  const row=rows[0];
  if(!row?.id||!(row.isCollection?.()||row.isLibrary?.()))return null;
  // The tree selection can change before the item view finishes switching.
  const selected=this.pane.getCollectionTreeRows?.()??[this.pane.getCollectionTreeRow?.()];
  if(selected.length!==1||selected[0]?.id!==row.id)return null;
  const collection=row.isCollection()?row.ref:null,libraryID=collection?.libraryID||row.ref?.libraryID||this.pane.getSelectedLibraryID();
  return {view,collection,libraryID,pref:'paperloop.workbench.v1.'+libraryID+'.'+(collection?.key||'library')};
 }
 async sync(force=false){
  if(this.closed||this.syncing||this.busy||this.drag)return;
  this.syncing=true;
  try{
   const ctx=this.context();
   if(!ctx){this.pref=null;this.applyVisibility();return;}
   if(this.view!==ctx.view){
    if(this.view?.onRefresh?.removeListener&&this.refreshListener)this.view.onRefresh.removeListener(this.refreshListener);
    this.view=ctx.view;this.refreshListener=()=>{this.dirty=true;};this.view.onRefresh?.addListener(this.refreshListener);this.dirty=true;
   }
   const changed=this.pref!==ctx.pref;
   const raw=Zotero.Prefs.get(ctx.pref)||'';
   if(!force&&!changed&&!this.dirty&&raw===this.raw){this.applyVisibility();return;}
   const members=ctx.collection?ctx.collection.getChildItems():await Zotero.Items.getAll(ctx.libraryID,true,false);
   if(this.closed||this.context()?.pref!==ctx.pref)return;
   const state=this.board.load(ctx.pref);
   if(state.rows.some(r=>!r||typeof r.id!=='string')||new Set(state.rows.map(r=>r.id)).size!==state.rows.length)throw new Error('原编排记录无效，未覆盖数据');
   this.items=new Map(members.filter(i=>!i.deleted&&i.isRegularItem()).map(i=>[this.board.identity(i),i]));
   this.visible=new Set(ctx.view.getSortedItems().filter(i=>!i.deleted&&i.isRegularItem?.()).map(i=>this.board.identity(i)));
   // Never delete historical rows due to a quick-search filter or collection switch.
   const stored=new Set(state.rows.map(r=>r.id));let added=false;
   for(const [id,item] of this.items){if(!stored.has(id)){state.rows.push({id,key:item.key,libraryID:item.libraryID,title:item.getField('title'),excluded:false,citation:null});added=true;}}
   if(changed||raw!==this.raw)this.history=[];
   if(changed){this.filter='all';this.selected=null;if(this.list)this.list.scrollTop=0;}
   this.pref=ctx.pref;this.raw=raw;this.state=state;this.collectionName=ctx.collection?.name||'我的文库';this.libraryID=ctx.libraryID;
   if(added){this.board.save(this.pref,state);this.raw=Zotero.Prefs.get(this.pref)||'';}
   if(!this.visible.has(this.selected))this.selected=null;
   this.dirty=false;this.applyVisibility();this.render();
  }finally{this.syncing=false;}
 }
 rows(){return this.state.rows.filter(r=>this.items.has(r.id));}
 ordered(){const rows=this.rows();return [...rows.filter(r=>!r.excluded),...rows.filter(r=>r.excluded)];}
 applyVisibility(){
  const show=this.enabled&&!!this.pref;
  this.native.hidden=show?true:this.nativeHidden;
  // The native XUL flex rule wins over hidden in some Zotero releases.
  if(show)this.native.style.setProperty('display','none','important');else this.restoreNativeDisplay();
  this.root.classList.toggle('pl-off',!show);
  this.root.classList.toggle('pl-linked',!!this.state.word);
  for(const n of [this.tools,this.columns,this.list,this.bottom,this.status])n.hidden=!show;
  this.file.hidden=this.buttons['change-word'].hidden=!show||!this.state.word;
  this.label('mode',show?'结束编排':'开启编排',show?'返回 Zotero 文献列表':'编排当前分类的文献');
  this.buttons.mode.disabled=!this.pref||this.busy;
  const title=this.pref?this.collectionName:'请选择一个分类或文库';
  if(this.heading.textContent!==title)this.heading.textContent=this.heading.title=title;
  this.updateAgent();
 }
 matches(row,key){
  if(key==='all')return true;
  if(key==='gray')return !!row.excluded;
  return !row.excluded&&!!row.citation===(key==='cited');
 }
 filteredRows(){
  return this.ordered().filter(r=>this.visible.has(r.id)&&this.matches(r,this.filter));
 }
 setFilter(key){
  if(this.busy||this.drag||!this.filters[key]||this.filters[key].hidden||this.filter===key)return;
  this.filter=key;this.list.scrollTop=0;this.render();
 }
 message(text,kind=''){
  this.status.dataset.kind=kind;this.status.textContent=text;
 }
 assertCurrent(){if(this.closed||!this.pref||this.context()?.pref!==this.pref)throw new Error('分类已切换，请在当前分类中重试');if((Zotero.Prefs.get(this.pref)||'')!==this.raw)throw new Error('编排已在另一窗口更新，请重试');}
 persist(next,record=true){this.assertCurrent();this.board.save(this.pref,next);if(record){this.history.push(JSON.parse(JSON.stringify(this.state)));if(this.history.length>20)this.history.shift();}this.state=JSON.parse(JSON.stringify(next));this.raw=Zotero.Prefs.get(this.pref)||'';}
 mutate(fn,message){this.assertCurrent();const next=JSON.parse(JSON.stringify(this.state));fn(next);this.persist(next);this.render();if(message)this.message(message,'saved');}
 async run(fn){
  if(this.busy||this.closed||this.drag)return;
  try{await this.sync(true);}catch(e){this.error(e);return;}if(this.syncing)return;
  this.busy=true;this.updateButtons();
  try{this.assertCurrent();await fn();}catch(e){this.error(e);}finally{this.busy=false;this.updateButtons();if(this.context()?.pref!==this.pref){this.dirty=true;await this.sync();}}
 }
 error(e){if(!this.closed)this.message(e.message||String(e),'error');Zotero.logError(e);}
 updateSelection(reveal=false){
  const item=this.items.get(this.selected);
  const node=item&&this.doc.getElementById('paperloop-row-'+item.id);
  const previous=this.list.querySelector('[aria-selected=true]');
  if(previous&&previous!==node)previous.setAttribute('aria-selected','false');
  if(node){
   node.setAttribute('aria-selected','true');
   this.list.setAttribute('aria-activedescendant',node.id);
   if(reveal)node.scrollIntoView({block:'nearest'});
  }else this.list.removeAttribute('aria-activedescendant');
  this.updateButtons();
 }
 select(id){
  if(this.busy||!this.visible.has(id))return;
  this.selected=id;this.updateSelection(true);this.list.focus();
  const item=this.items.get(id),pref=this.pref;
  if(item)Promise.resolve(this.pane.selectItem(item.id)).then(()=>{
   if(!this.closed&&this.enabled&&this.pref===pref&&this.selected===id)this.list.focus();
  }).catch(e=>this.error(e));
 }
 moveVisible(id,target,after){
  // Interleave the reordered subset back into its existing slots. A search
  // result or a Word filter must never reorder invisible records.
  const rows=this.filteredRows().filter(r=>!r.excluded);
  const ordered=rows.map(r=>r.id),ids=new Set(ordered);
  if(!ids.has(id)||!ids.has(target)||id===target)return;
  ordered.splice(ordered.indexOf(id),1);
  ordered.splice(ordered.indexOf(target)+(after?1:0),0,id);
  this.selected=id;
  if(rows.some((r,i)=>r.id!==ordered[i])){
   this.mutate(next=>{
    const byID=new Map(next.rows.map(r=>[r.id,r]));let i=0;
    next.rows=next.rows.map(r=>ids.has(r.id)?byID.get(ordered[i++]):r);
   },'编排顺序已保存');
  }
  this.updateSelection(true);this.list.focus();
 }
 shift(delta){
  const rows=this.filteredRows().filter(r=>!r.excluded),i=rows.findIndex(r=>r.id===this.selected);
  if(i>=0&&rows[i+delta])this.moveVisible(this.selected,rows[i+delta].id,delta>0);
 }
 toggleGray(){
  const row=this.filteredRows().find(r=>r.id===this.selected);if(!row)return;
  this.mutate(next=>{next.rows.find(r=>r.id===row.id).excluded=!row.excluded;},
   row.excluded?'已恢复编号':'已暂停编号，文献与 Word 引文均保留');
 }
 undo(){
  if(!this.history.length)return;
  this.persist(this.history[this.history.length-1],false);this.history.pop();
  this.render();this.message('已撤销上一步编排','saved');
 }
 keydown(e){
  if(e.key==='Escape'){this.cancelDrag();return;}
  if(!['ArrowUp','ArrowDown'].includes(e.key)||this.busy||this.drag)return;e.preventDefault();
  const delta=e.key==='ArrowUp'?-1:1;
  if(e.altKey){this.run(()=>this.shift(delta));return;}
  const rows=this.filteredRows(),i=rows.findIndex(r=>r.id===this.selected);
  const next=rows[Math.max(0,Math.min(rows.length-1,i+delta))];if(next)this.select(next.id);
 }
 updateButtons(){
  const shown=this.filteredRows(),rows=shown.filter(r=>!r.excluded),i=rows.findIndex(r=>r.id===this.selected);
  const chosen=shown.find(r=>r.id===this.selected),disabled=this.busy||!this.pref||!this.enabled;
  this.buttons.up.disabled=disabled||i<=0;this.buttons.down.disabled=disabled||i<0||i===rows.length-1;
  const gray=this.buttons.gray,restore=!!chosen?.excluded;
  gray.disabled=disabled||!chosen;
  if(gray.dataset.restore!==String(restore)){
   gray.dataset.restore=String(restore);gray.querySelector('svg')?.remove();
   gray.prepend(this.icon(gray,restore?'restore':'remove'));
   this.label('gray',restore?'恢复':'灰置',restore?'恢复编号':'暂停编号，保留原文献和引文');
  }
  this.buttons.undo.disabled=disabled||!this.history.length;
  this.buttons.word.disabled=disabled;this.buttons['change-word'].disabled=disabled;this.buttons.mode.disabled=this.busy||!this.pref;
  this.count.textContent=chosen?(restore?'已选灰置文献':'已选 '+this.numbers.get(chosen.id)+' 号')+' · 共 '+shown.length+' 篇':
   this.filter==='all'?rows.length+' 篇编排中 · '+(shown.length-rows.length)+' 篇灰置':'共 '+shown.length+' 篇';
 }
 render(){
  if(this.closed)return;
  this.applyVisibility();
  const scroll=this.list.scrollTop,rows=this.ordered(),word=this.state.word;
  this.numbers=new Map(rows.filter(r=>!r.excluded).map((r,i)=>[r.id,i+1]));
  const visible=rows.filter(r=>this.visible.has(r.id));
  if(!word&&['cited','uncited'].includes(this.filter))this.filter='all';
  for(const [key,b] of Object.entries(this.filters)){
   b.hidden=!word&&['cited','uncited'].includes(key);
   b.setAttribute('aria-pressed',String(this.filter===key));
   b.counter.textContent=String(visible.filter(r=>this.matches(r,key)).length);
  }
  this.label('word',word?'按 Word 更新':'关联 Word',word?'按已保存正文的首次引用顺序更新编号':'选择带 Zotero 引文的 .docx 文档');
  this.filename.textContent=word?word.path.split(/[\\/]/).pop():'';
  this.filename.title=this.filename.textContent;
  const unmatched=word?.unknown?.length||0;
  this.unmatched.hidden=!unmatched;this.unmatched.textContent=unmatched?'未匹配 '+unmatched+' 篇':'';
  const shown=visible.filter(r=>this.matches(r,this.filter));
  if(!shown.some(r=>r.id===this.selected))this.selected=null;
  let divider=false;
  const fragment=this.doc.createDocumentFragment();
  for(const row of shown){
   if(row.excluded&&!divider&&this.filter==='all'){
    this.element('div','pl-group',fragment,'已灰置 · 暂不编号');divider=true;
   }
   const item=this.items.get(row.id),n=this.element('div','pl-row'+(row.excluded?' pl-gray':''),fragment);
   n.dataset.id=row.id;n.id='paperloop-row-'+item.id;n.setAttribute('role','option');n.setAttribute('aria-selected',String(this.selected===row.id));
   const grip=this.element('span','pl-grip',n);
   if(!row.excluded){this.icon(grip,'grip');grip.title='拖动调整顺序';}
   this.element('span','pl-num',n,row.excluded?'—':String(this.numbers.get(row.id)).padStart(2,'0'));
   const title=item.getField('title')||'无标题';
   this.element('span','pl-title',n,title).title=title;
   const author=[item.getField('firstCreator'),String(item.getField('date')||'').slice(0,4)].filter(Boolean).join(' · ');
   this.element('span','pl-meta',n,author).title=author;
   const usage=row.citation?(row.excluded?'仍引用 · ':'首次引用 ')+row.citation:word?'未引用':'';
   this.element('span','pl-usage',n,usage).dataset.cited=String(!!row.citation);
  }
  if(!shown.length){
   const empty=this.element('div','pl-empty',fragment);
   this.icon(empty,'papers');
   const titles={all:'当前列表没有文献',gray:'暂无灰置文献',cited:'没有已引用的文献',uncited:'没有未引用的文献'};
   this.element('strong','',empty,titles[this.filter]);
   this.element('span','',empty,this.filter==='all'?'清除搜索条件，或把文献加入这个分类。':'切换到「全部」查看当前分类的其他文献。');
  }
  this.list.replaceChildren(fragment);this.list.scrollTop=scroll;this.updateSelection();
  this.message(word?'拖动整行或按 Alt + ↑ / ↓ 调整顺序 · Word 列显示正文首次引用顺序':'拖动整行或按 Alt + ↑ / ↓ 调整顺序 · 编排自动保存在本机');
 }
 async readWord(choose){
  const pref=this.pref;let path=choose?null:this.state.word?.path;
  if(!path){const {FilePicker}=ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');const picker=new FilePicker();picker.init(this.win,'选择已保存的 Word 论文',picker.modeOpen);picker.appendFilter('Word 文档','*.docx');if(await picker.show()!==picker.returnOK)return;path=picker.file;}
  this.status.textContent='正在读取 Word 引文…';const result=await this.board.resolve(this.board.readDocx(path,this.win),this.libraryID);this.assertCurrent();if(this.pref!==pref)throw new Error('分类已切换，未更新原编排');
  const outside=result.found.filter(r=>!this.items.has(r.id));result.found=result.found.filter(r=>this.items.has(r.id));
  if(!result.found.length)throw new Error('Word 引文未匹配当前分类，原顺序保留');
  this.persist(this.board.merge(this.state,result,path));this.filter='all';this.list.scrollTop=0;this.render();if(outside.length)this.status.textContent+=' · '+outside.length+' 篇引用不在当前分类，未自动加入';
 }
 pointerDown(e){const n=e.target.closest('[data-id]'),row=this.rows().find(r=>r.id===n?.dataset.id);if(e.button!==0||this.busy||!row||row.excluded)return;this.drag={id:row.id,x:e.clientX,y:e.clientY,pointer:e.pointerId,pref:this.pref,started:false};this.list.setPointerCapture(e.pointerId);}
 pointerMove(e){const d=this.drag;if(!d)return;if(!d.started&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return;d.started=true;e.preventDefault();this.clearDrop();
  this.doc.getElementById('paperloop-row-'+this.items.get(d.id)?.id)?.classList.add('pl-dragging');
  const n=this.doc.elementFromPoint(e.clientX,e.clientY)?.closest('[data-id]');if(n&&this.list.contains(n)){const row=this.rows().find(r=>r.id===n.dataset.id);if(row&&!row.excluded&&row.id!==d.id){const rect=n.getBoundingClientRect();d.target=row.id;d.after=e.clientY>rect.top+rect.height/2;n.classList.add(d.after?'pl-after':'pl-before');}else d.target=null;}else d.target=null;
  const rect=this.list.getBoundingClientRect();if(e.clientY<rect.top+28)this.list.scrollTop-=18;else if(e.clientY>rect.bottom-28)this.list.scrollTop+=18;
 }
 pointerUp(e){const d=this.drag;if(!d)return;this.drag=null;this.clearDrop();if(this.list.hasPointerCapture(e.pointerId))this.list.releasePointerCapture(e.pointerId);if(!d.started){this.select(d.id);return;}this.suppressClick=true;this.win.setTimeout(()=>{this.suppressClick=false;},0);if(!d.target||d.pref!==this.pref||this.context()?.pref!==d.pref)return;
  this.run(()=>this.moveVisible(d.id,d.target,d.after));
 }
 clearDrop(){this.list.querySelectorAll('.pl-before,.pl-after,.pl-dragging').forEach(n=>n.classList.remove('pl-before','pl-after','pl-dragging'));}
 restoreNativeDisplay(){if(this.nativeDisplay.value)this.native.style.setProperty('display',this.nativeDisplay.value,this.nativeDisplay.priority);else this.native.style.removeProperty('display');}
 cancelDrag(){const d=this.drag;this.drag=null;this.clearDrop();if(d&&this.list.hasPointerCapture(d.pointer))this.list.releasePointerCapture(d.pointer);}
 dispose(){this.closed=true;this.win.clearInterval(this.timer);this.cancelDrag();this.resize.disconnect();Zotero.Notifier.unregisterObserver(this.observerID);if(this.view?.onRefresh?.removeListener&&this.refreshListener)this.view.onRefresh.removeListener(this.refreshListener);this.native.hidden=this.nativeHidden;this.restoreNativeDisplay();this.root.remove();}
};
