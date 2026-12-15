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
  if(!this.native)throw new Error(this.t('未找到 Zotero 文献列表','Zotero item list is unavailable'));
  this.nativeHidden=this.native.hidden;
  this.nativeDisplay={value:this.native.style.getPropertyValue('display'),priority:this.native.style.getPropertyPriority('display')};
  const el=(tag,cls,parent,text)=>this.element(tag,cls,parent,text);
  this.root=el('section','pl-off');this.root.id='paperloop-inline-board';
  this.root.setAttribute('aria-label','PaperLoop');
  this.style=el('style','',this.root,PaperLoopWorkbenchStyle);
  this.top=el('header','pane-header pl-top',this.root);
  const button=(id,css,icon,parent,fn)=>{
   const b=el('button',css,parent);b.type='button';b.dataset.action=id;
   if(icon)this.icon(b,icon);
   b.labelEl=el('span','',b);b.addEventListener('click',fn);this.buttons[id]=b;return b;
  };
  const left=el('div','header-left',this.top),brand=el('div','brand',left);
  this.icon(brand,'brand');el('span','brand-title',brand,'PaperLoop');
  const agent=button('agent','agent-trigger','agent',left,()=>this.toggleAgent());
  this.dot=el('span','status-dot off',agent);this.icon(agent,'chevron');
  agent.setAttribute('aria-expanded','false');agent.setAttribute('aria-controls','paperloop-agent-details');
  const right=el('div','header-right',this.top);
  this.searchBox=el('div','search-box',right);this.icon(this.searchBox,'search');
  this.search=el('input','search-input',this.searchBox);this.search.type='search';
  this.search.addEventListener('input',()=>{this.list.scrollTop=0;this.render();});
  this.search.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){this.search.value='';this.render();}});
  button('pause','btn','pause',right,()=>this.agentAction((a,s)=>a.control(s,{op:'pause',value:!s.paused})));
  button('mode','btn',null,right,()=>this.run(()=>{
   this.enabled=!this.enabled;Zotero.Prefs.set('paperloop.workbench.inline.enabled',this.enabled);
   this.applyVisibility();if(this.enabled)this.list.focus();
  }));
  // The compact toolbar replaces the previous duplicate status strip.
  this.agentSlot=el('div','pl-agent-slot',this.root);this.agentSlot.id='paperloop-agent-slot';this.agentSlot.hidden=true;
  this.agentInfo=el('section','agent-panel-wrap',this.root);
  this.agentInfo.id='paperloop-agent-details';this.agentInfo.hidden=true;
  const card=el('div','agent-menu-card',this.agentInfo),bar=el('div','menu-bar',card);
  const conn=el('div','conn-info',bar);
  this.panelDot=el('span','status-dot off',conn);this.agentTarget=el('span','conn-label',conn);
  this.device=el('span','conn-sub',conn);
  const options=el('div','menu-controls',bar);
  this.modes=el('div','segmented',options);
  this.mode='session';
  for(const mode of ['remember','session'])button(mode,'seg-btn',null,this.modes,()=>{
   this.agentAction((a,s)=>{if(s)a.setMode(s,mode);this.mode=mode;});
  });
  const languages=el('div','segmented',options);
  for(const code of ['zh','en']){
   const b=button(code,'seg-btn',null,languages,()=>{
    Zotero.Prefs.set('paperloop.language',code);this.localize();this.render();Zotero.PaperLoopAgent?.refresh();
   });
   b.lang=code;b.labelEl.textContent=code==='en'?'EN':'中';b.title=code==='en'?'English':'中文';
  }
  const grid=el('div','menu-grid',card),scope=el('div','menu-section',grid),tasks=el('div','menu-section',grid);
  const head=el('div','section-head',scope);
  this.collectionTitle=el('span','section-title',head);
  button('add','link-action','add',head,()=>this.agentAction((a,s)=>{
   const selection=this.selection(a).filter(c=>!s.grants.has(c.key));if(selection.length)a.include(s,selection);
  }));
  this.collectionList=el('div','collection-list',scope);
  this.picker=el('div','pl-picker',scope);this.collectionPicker=el('select','',this.picker);
  this.collectionPicker.addEventListener('change',()=>{this.picked=this.collectionPicker.value;this.updateAgent(true);});
  button('grant','btn',null,this.picker,()=>this.agentAction((a,s)=>{
   const c=this.choice();if(c)a.include(s,[c]);this.picked='';
  }));
  const taskHead=el('div','section-head',tasks);
  this.taskTitle=el('span','section-title',taskHead);
  this.taskSummary=el('span','conn-sub',taskHead);
  this.tasks=el('div','task-list',tasks);
  this.agentHint=el('div','pl-hint',tasks);
  this.agentActions=el('div','pl-connect',card);
  this.connectHint=el('span','pl-note',this.agentActions);
  this.devices=el('div','pl-stage',this.agentActions);
  button('configure','link-action',null,this.agentActions,()=>this.agentAction((a,s)=>{
   if(s){a.revoke();return;}
   const targets=this.targets(a);if(!targets.length)throw new Error(this.t('请先选择分类','Choose a collection first'));
   a.begin(targets[0],targets.slice(1),this.mode);this.showCode=true;
  }));
  this.revealCode=button('reveal','btn',null,this.agentActions,()=>{this.showCode=!this.showCode;this.updateAgent(true);});
  this.code=el('span','pl-code',this.agentActions);
  this.disconnect=button('disconnect','link-action',null,this.agentActions,()=>{
   this.confirmDisconnect=true;this.updateAgent(true);
  });
  button('forget','btn',null,this.agentActions,()=>this.agentAction(a=>{a.revoke();this.confirmDisconnect=false;}));
  button('cancel','link-action',null,this.agentActions,()=>{this.confirmDisconnect=false;this.updateAgent(true);});
  this.agentError=el('div','pl-error',card);this.agentError.setAttribute('role','alert');this.agentError.hidden=true;
  this.area=el('section','list-area',this.root);
  this.columns=el('div','list-header pl-columns',this.area);
  this.headings=['','col-subject','col-source','col-year','col-state'].map(cls=>el('span',cls,this.columns));
  this.list=el('div','paper-list pl-list',this.area);this.list.setAttribute('role','listbox');this.list.tabIndex=0;
  this.bottom=el('footer','pane-footer pl-bottom',this.root);
  const wordTools=el('div','word-status',this.bottom);
  el('span','word-mark',wordTools,'W');
  button('word','link-action',null,wordTools,()=>this.run(()=>this.readWord(!this.state.word)));
  this.file=el('div','word-doc',wordTools);this.filename=el('span','pl-filename',this.file);
  this.unmatched=el('span','pl-unmatched',wordTools);
  button('change-word','link-action',null,wordTools,()=>this.run(()=>this.readWord(true)));
  this.tools=el('div','pl-tools filter-group',this.bottom);this.tools.setAttribute('role','group');
  for(const key of ['all','cited','uncited','gray']){
   const b=el('button','filter-btn',this.tools);b.type='button';b.dataset.filter=key;
   b.label=el('span','',b);b.counter=el('small','',b);
   b.addEventListener('click',()=>this.setFilter(key));this.filters[key]=b;
  }
  const controls=el('div','footer-actions pl-controls',this.bottom);
  button('up','btn','up',controls,()=>this.run(()=>this.shift(-1)));
  button('down','btn','down',controls,()=>this.run(()=>this.shift(1)));
  button('gray','btn btn-pill-blue','remove',controls,()=>this.run(()=>this.toggleGray()));
  button('undo','btn','undo',controls,()=>this.run(()=>this.undo()));
  this.status=el('div','pl-status',this.root);this.status.setAttribute('role','status');
  this.root.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&!this.agentInfo.hidden&&!this.drag&&event.target!==this.search){
    event.stopPropagation();this.toggleAgent();this.buttons.agent.focus();
   }
  });
  this.localize();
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
   this.root.classList.toggle('pl-narrow',w<680);this.root.classList.toggle('pl-small',w<535);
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
  if(PaperLoopWorkbenchIcons[name]){
   if(!this.glyphs)this.glyphs=new Map();
   if(!this.glyphs.has(name)){
    const node=new this.win.DOMParser().parseFromString(PaperLoopWorkbenchIcons[name],'image/svg+xml').documentElement;
    this.glyphs.set(name,this.doc.importNode(node,true));
   }
   const icon=this.glyphs.get(name).cloneNode(true);parent.append(icon);return icon;
  }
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
  svg.setAttribute('class','icon');path.setAttribute('d',paths[name]);svg.append(path);parent.append(svg);return svg;
 }
 label(id,text,title){
  const b=this.buttons[id];if(b.labelEl.textContent!==text)b.labelEl.textContent=text;
  if(title&&b.title!==title)b.title=title;
 }
 t(zh,en){return this.lang==='en'?en:zh;}
 localize(){
  this.lang=Zotero.Prefs.get('paperloop.language')==='en'?'en':'zh';
  this.root.lang=this.lang==='en'?'en':'zh-CN';
  const t=(zh,en)=>this.t(zh,en);
  const menu=this.board.windows?.get(this.win);
  menu?.setAttribute('label',t('PaperLoop 文献编排','PaperLoop · Reading order'));
  this.agentInfo.setAttribute('aria-label',t('Agent 文献收藏','Agent collection'));
  this.list.setAttribute('aria-label',t('当前分类文献','Papers in this collection'));
  this.tools.setAttribute('aria-label',t('筛选编排列表','Filter reading order'));
  this.search.placeholder=t('筛选文献…','Filter papers…');this.search.setAttribute('aria-label',this.search.placeholder);
  this.label('agent',t('Agent 菜单','Agent menu'));
  this.label('remember',t('记住浏览器','Remember'),t('退出并重新打开 Zotero 后自动连接','Reconnect when Zotero reopens'));
  this.label('session',t('仅本次使用','This session'),t('退出 Zotero 后断开','Disconnect when Zotero quits'));
  this.label('up',t('上移','Up'),t('上移选中文献 (Alt + ↑)','Move up (Alt + ↑)'));
  this.label('down',t('下移','Down'),t('下移选中文献 (Alt + ↓)','Move down (Alt + ↓)'));
  this.label('undo',t('撤销','Undo'),t('撤销上一次编排','Undo last change'));
  this.label('change-word',t('更换','Change'),t('选择其他 Word 文档','Choose another Word document'));
  this.label('grant',t('添加','Add'));this.label('disconnect',t('断开连接','Disconnect'));
  this.label('forget',t('确认断开','Disconnect'));this.label('cancel',t('取消','Cancel'));
  this.collectionTitle.textContent=t('收藏分类','Collections');
  this.collectionPicker.setAttribute('aria-label',t('选择文献分类','Choose a collection'));
  this.taskTitle.textContent=t('最近提取任务','Recent tasks');
  const keys=['all','cited','uncited','gray'];
  keys.forEach((k,i)=>{this.filters[k].label.textContent=t(['全部','已引用','未引用','已灰置'][i],['All','Cited','Uncited','Excluded'][i]);});
  this.headings.forEach((n,i)=>{n.textContent=t(['编号','题名','作者','年份','引用状态'][i],['No.','Title','Author','Year','Citations'][i]);});
  for(const key of ['zh','en'])this.pressed(key,key===this.lang);
  delete this.buttons.gray.dataset.restore;this.agentStamp=null;
 }
 pressed(key,value){
  const b=this.buttons[key];b.classList.toggle('active',value);b.setAttribute('aria-pressed',String(value));
 }
 openAgent(){
  if(this.agentInfo.hidden)this.toggleAgent();
  this.buttons.agent.focus();
 }
 toggleAgent(){
  this.agentInfo.hidden=!this.agentInfo.hidden;this.buttons.agent.setAttribute('aria-expanded',String(!this.agentInfo.hidden));
  this.showCode=this.confirmDisconnect=false;this.picked='';this.agentError.hidden=true;
  this.updateAgent(true);
 }
 agentAction(fn){
  const a=Zotero.PaperLoopAgent;if(!a?.registered)return;
  this.agentError.hidden=true;
  try{fn(a,a.active());}
  catch(e){this.agentError.textContent=this.lang==='en'?({
   STALE_BROWSER:'Open the browser and try again.',LIBRARY_MISMATCH:'Choose collections in the same library.',
   NO_COLLECTION:'Choose a collection first.',TARGET_UNAVAILABLE:'The collection is no longer writable.',
   AGENT_UNAVAILABLE:'The local service is unavailable.'
  }[e.code]||'Refresh the connection and try again.'):e.message;this.agentError.hidden=false;}
  this.updateAgent(true);
 }
 selection(a){
  try{return a.selectedCollections(this.win).filter(c=>c&&!c.deleted&&Zotero.Libraries?.get(c.libraryID)?.editable!==false);}
  catch(_){return [];}
 }
 choice(){return this.choices?.find(c=>c.key===this.picked);}
 targets(a){const picked=this.choice();return picked?[picked]:this.selection(a);}
 updateAgent(force=false){
  const api=Zotero.PaperLoopAgent,t=(zh,en)=>this.t(zh,en);
  const buttons=this.buttons;
  buttons.agent.hidden=!api?.registered;
  if(!api?.registered){buttons.pause.hidden=true;this.agentInfo.hidden=true;buttons.agent.setAttribute('aria-expanded','false');return;}
  const s=api.active(),state=api.status(s),paired=!!s?.publicKey,phase=state.phase;
  const states={
   ready:t('浏览器已连接','Browser connected'),offline:t('等待浏览器连接','Waiting for browser'),
   paused:t('收藏已暂停','Collection paused'),running:t('正在收藏','Saving a paper'),
   login_required:t('等待网站登录','Sign-in required'),verification_required:t('等待网站验证','Verification required'),
   access_denied:t('网站拒绝访问','Access denied'),pairing:t('等待配对','Waiting for code'),
   expired:t('配对码已过期','Code expired'),disconnected:t('浏览器已断开','Disconnected')
  };
  const label=states[phase]||t('连接浏览器','Connect a browser');
  const dot='status-dot'+(['ready','running'].includes(phase)?'':paired?' paused':' off');
  if(this.dot.className!==dot)this.dot.className=dot;
  if(buttons.agent.title!==label)buttons.agent.title=label;
  buttons.pause.hidden=!paired||!s.collectionKey;
  if(paired){
   this.label('pause',s.paused?t('恢复收藏','Resume'):t('暂停收藏','Pause'),t('暂停或恢复所有分类的新任务','Pause or resume new tasks in all collections'));
   const icon=buttons.pause.querySelector('svg');if(icon)icon.style.display=s.paused?'none':'';
  }
  if(this.agentInfo.hidden)return;
  const selected=this.selection(api);
  const source=s?.libraryID||selected[0]?.libraryID||this.pane.getSelectedLibraryID?.();
  const key=[source,...selected.map(c=>c.key+c.name)].join(':');
  if(force||key!==this.choiceKey||this.dirty||this.choiceVersion!==s?.revision){
   this.choiceKey=key;this.choiceVersion=s?.revision;
   try{
    this.choices=(Zotero.Collections?.getByLibrary(source,true)||selected).filter(c=>!c.deleted&&!s?.grants.has(c.key)&&c.libraryID===source);
   }catch(_){this.choices=selected.filter(c=>!s?.grants.has(c.key));}
   if(!this.choice())this.picked='';
  }
  const browsers=!s?api.availableBrowsers():[],grants=s?api.destinations(s):[],tasks=s?api.recent(s):[];
  const timeLeft=s&&!paired?Math.max(0,Math.ceil((s.codeUntil-Date.now())/1000)):0;
  const stamp=JSON.stringify([key,this.picked,browsers,grants,tasks,label,this.lang,s?.mode,s?.revision,s?.jobs.size,timeLeft,this.choiceKey]);
  if(!force&&stamp===this.agentStamp)return;
  this.agentStamp=stamp;
  const targets=this.targets(api),mode=s?.mode||this.mode;
  const first=targets[0],canConnect=!!first&&targets.every(c=>c.libraryID===first.libraryID);
  this.panelDot.className=dot;this.agentTarget.textContent=label;
  this.device.textContent=paired?[s.browser,s.id?.slice(0,6).toUpperCase()].filter(Boolean).join(' · '):'';
  this.modes.hidden=paired&&!s.channel;
  for(const name of ['remember','session'])this.pressed(name,mode===name);
  this.picker.hidden=!!s&&!paired||!this.choices.length;
  const picker=this.collectionPicker;
  const options=[['',s?t('添加其他分类…','Add a collection…'):t('使用左侧选中的分类','Use selected collections')],...this.choices.map(c=>[c.key,'  '.repeat(Math.min(6,c.level||0))+c.name])];
  const signature=JSON.stringify(options);
  if(this.optionsStamp!==signature){
   picker.replaceChildren();for(const [key,name] of options)this.element('option','',picker,name).value=key;
   this.optionsStamp=signature;
  }
  picker.value=this.picked||'';buttons.grant.hidden=!paired;buttons.grant.disabled=!this.choice();
  const extra=selected.filter(c=>!s?.grants.has(c.key));
  buttons.add.hidden=!paired||!extra.length||extra.some(c=>c.libraryID!==source);
  this.label('add',t('添加当前分类','Add selected'));
  const visible=grants.length?grants:targets.map(c=>({collectionName:c.name,collectionKey:c.key}));
  this.renderDestinations(visible,paired,api,s);
  this.renderTasks(tasks,api,s);
  const login=['login_required','verification_required','access_denied'].includes(phase);
  this.agentHint.hidden=!login;
  if(login)this.agentHint.textContent=t(api.describe(s).hint,phase==='access_denied'?
   'Open the article and check your network and access rights before resuming.':
   'Complete sign-in or verification in the browser, then ask Agent to resume.');
  const waiting=!!s&&!paired;
  buttons.configure.hidden=paired;buttons.configure.disabled=!s&&!canConnect;
  this.label('configure',waiting?t('取消配对','Cancel pairing'):t('使用配对码','Use a code'));
  this.revealCode.hidden=!waiting;this.code.hidden=!waiting||!this.showCode;
  this.label('reveal',this.showCode?t('隐藏配对码','Hide code'):t('查看配对码','Show code'));
  this.code.textContent=this.code.hidden?'':s.code;
  this.disconnect.hidden=!paired||this.confirmDisconnect;
  buttons.forget.hidden=buttons.cancel.hidden=!paired||!this.confirmDisconnect;
  this.devices.replaceChildren();
  for(const candidate of browsers){
   const name=candidate.browser+' · '+candidate.id.slice(0,6).toUpperCase();
   const b=this.element('button','btn btn-primary',this.devices,t('连接 ','Connect ')+name);b.type='button';b.disabled=!canConnect;
   b.addEventListener('click',()=>this.agentAction(a=>{
    const current=this.targets(a);
    if(current.map(c=>c.libraryID+':'+c.key).join()!==targets.map(c=>c.libraryID+':'+c.key).join())
     throw new Error(this.t('分类已切换，请重试','Selection changed. Try again.'));
    a.connect(candidate.id,current,this.mode);this.picked='';
   }));
  }
  const hint=this.connectHint;
  hint.textContent=paired?(this.confirmDisconnect?t('断开后将清除本次任务，已存文献保留。','Disconnect and clear this queue? Saved papers stay in Zotero.'):
   !s.collectionKey?t('开启一个分类即可恢复收藏。','Enable a collection to resume.'):
   s.paused?t('所有分类的新任务已暂停。','New tasks are paused for all collections.'):
   mode==='remember'?t('下次打开 Zotero 时自动连接。','Reconnects when Zotero reopens.'):t('退出 Zotero 后断开。','Disconnects when Zotero quits.')):
   waiting?t('在浏览器侧栏输入配对码。剩余 ','Enter the code in the sidebar. ')+Math.floor(timeLeft/60)+':'+String(timeLeft%60).padStart(2,'0'):
   !canConnect?t('选择一个可写的文献分类。','Choose a writable collection.'):
   browsers.length?t('核对浏览器标识后，允许 Agent 保存到以上分类。','Check the browser ID to allow Agent to save to these collections.'):
   t('打开已启用 PaperLoop 的浏览器，等待自动发现。','Open a browser with PaperLoop enabled.');
 }
 renderDestinations(dests,paired,api,s){
  const t=(zh,en)=>this.t(zh,en),list=this.collectionList;
  const stamp=JSON.stringify([this.lang,dests,paired]);
  if(stamp===this.grantStamp&&s===this.grantSession)return;
  this.grantSession=s;this.grantStamp=stamp;
  const focus=this.doc.activeElement?.dataset?.grant;
  const scroll=list.scrollTop;list.replaceChildren();
  if(!dests.length)this.element('div','pl-note',list,t('选择允许 Agent 保存文献的分类。','Choose where Agent may save papers.'));
  for(const d of dests){
   const row=this.element('div','collection-row',list),name=this.element('div','col-name-wrap',row);
   this.icon(name,'folder');this.element('span','col-name',name,d.collectionName).title=d.collectionName;
   if(!paired)continue;
   const actions=this.element('div','col-actions',row),key=d.collectionKey;
   if(d.available===false)this.element('span','conn-sub',actions,t('不可写','Read only'));
   else if(d.enabled){
    const b=this.element('button','default-btn'+(d.isDefault?' is-default':''),actions,d.isDefault?t('默认','Default'):t('设为默认','Set default'));
    b.type='button';b.disabled=!!d.isDefault;b.dataset.grant='default'+key;
    b.setAttribute('aria-label',b.textContent+' · '+d.collectionName);
    b.addEventListener('click',()=>this.agentAction(()=>api.control(s,{op:'default',key})));
   }
   const toggle=this.element('button','switch',actions);toggle.type='button';toggle.dataset.grant=key;
   toggle.disabled=!d.enabled&&d.available===false;toggle.setAttribute('role','switch');
   toggle.setAttribute('aria-label',d.collectionName);toggle.setAttribute('aria-checked',String(!!d.enabled));
   toggle.title=d.enabled?t('仅关闭此分类，取消尚未写入的任务','Turn off only this collection and cancel pending tasks'):t('开启此分类','Enable this collection');
   toggle.addEventListener('click',()=>this.agentAction(()=>api.control(s,{op:'enable',key,value:!d.enabled})));
  }
  list.scrollTop=scroll;
  if(focus)Array.from(list.querySelectorAll('[data-grant]')).find(n=>n.dataset.grant===focus)?.focus({preventScroll:true});
 }
 renderTasks(tasks,api,s){
  const t=(zh,en)=>this.t(zh,en);
  const jobs=s?[...s.jobs.values()]:[],count=new Set(jobs.filter(j=>j.hasPDF).map(j=>j.itemKey||j.key)).size;
  this.taskSummary.textContent=count?count+t(' 篇含 PDF',' with PDF'):'';
  const stamp=JSON.stringify([tasks,this.lang,s?.libraryID]);
  if(this.taskStamp===stamp)return;this.taskStamp=stamp;
  this.tasks.replaceChildren();
  if(!tasks.length)this.element('div','pl-note',this.tasks,t('让 Agent 收藏一篇文献，题录和全文的保存结果会显示在这里。','Ask Agent to save a paper. Its citation and PDF status will appear here.'));
  const labels={saved:t('已保存','Saved'),metadata_only:t('仅题录','Citation only'),queued:t('排队中','Queued'),
   running:t('正在收藏','Saving'),cancelled:t('已取消','Cancelled'),access_denied:t('访问受限','Access denied'),
   login_required:t('等待登录','Sign-in required'),verification_required:t('等待验证','Verification required'),
   unrecognized:t('未识别文献','Unrecognized paper'),page_changed:t('网页已变化','Page changed'),uncertain:t('待核对','Check library')};
  for(const task of tasks){
   const source={sciencedirect:'ScienceDirect',cnki:t('知网','CNKI'),acs:'ACS',arxiv:'arXiv'}[task.site]||'';
   const card=this.element(task.itemKey?'button':'article','task-card',this.tasks);
   if(task.itemKey){
    card.type='button';card.title=t('在 Zotero 中查看','Show in Zotero');
    card.addEventListener('click',async()=>{
     try{
      const item=await Zotero.Items.getByLibraryAndKeyAsync(s.libraryID,task.itemKey);
      if(item&&!item.deleted){
       const id=this.board.identity(item);
       if(this.enabled&&this.visible.has(id)){this.filter='all';this.search.value='';this.render();this.select(id);}
       else await this.pane.selectItem(item.id);
      }
     }catch(e){this.error(e);}
    });
   }
   const top=this.element('span','task-top',card),status=this.element('span','task-status'+(task.hasPDF?' done':task.state==='running'?' running':''),top);
   if(task.hasPDF)this.icon(status,'done');
   const needsHelp=task.retried&&['unrecognized','failed'].includes(task.state);
   this.element('span','',status,needsHelp?t('重试后仍失败，请手动处理','Retry failed. Check article'):labels[task.state]||t('收藏失败','Failed'));
   if(task.updated)this.element('span','',top,api.clock(task.updated));
   this.element('span','task-title',card,task.title||source).title=task.title;
   const bottom=this.element('span','task-bottom',card);
   this.element('span','task-desc',bottom,task.collectionName).title=task.collectionName;
   const badges=this.element('span','badge-row',bottom);
   this.element('span','source-badge',badges,source);
   if(task.hasPDF)this.element('span','source-badge',badges,'PDF');
  }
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
   if(this.lang!==(Zotero.Prefs.get('paperloop.language')==='en'?'en':'zh')){this.localize();force=true;}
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
   if(state.rows.some(r=>!r||typeof r.id!=='string')||new Set(state.rows.map(r=>r.id)).size!==state.rows.length)throw new Error(this.t('原编排记录无效，未覆盖数据','Saved order is invalid. No changes were made.'));
   this.items=new Map(members.filter(i=>!i.deleted&&i.isRegularItem()).map(i=>[this.board.identity(i),i]));
   this.visible=new Set(ctx.view.getSortedItems().filter(i=>!i.deleted&&i.isRegularItem?.()).map(i=>this.board.identity(i)));
   // Never delete historical rows due to a quick-search filter or collection switch.
   const stored=new Set(state.rows.map(r=>r.id));let added=false;
   for(const [id,item] of this.items){if(!stored.has(id)){state.rows.push({id,key:item.key,libraryID:item.libraryID,title:item.getField('title'),excluded:false,citation:null});added=true;}}
   if(changed||raw!==this.raw)this.history=[];
   if(changed){this.filter='all';this.search.value='';this.picked='';this.choiceKey=null;this.selected=null;if(this.list)this.list.scrollTop=0;}
   this.pref=ctx.pref;this.raw=raw;this.state=state;this.collectionName=ctx.collection?.name||'我的文库';this.libraryID=ctx.libraryID;
   if(added){this.board.save(this.pref,state);this.raw=Zotero.Prefs.get(this.pref)||'';}
   if(!this.visible.has(this.selected))this.selected=null;
   this.choiceKey=null;this.dirty=false;this.render();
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
  for(const n of [this.tools,this.columns,this.list,this.bottom,this.status,this.area,this.searchBox])n.hidden=!show;
  this.file.hidden=this.buttons['change-word'].hidden=!show||!this.state.word;
  this.label('mode',show?this.t('原生列表','Zotero list'):this.t('开启编排','Reorder'),show?this.t('返回 Zotero 文献列表','Show Zotero list'):this.t('编排当前分类的文献','Reorder this collection'));
  this.buttons.mode.disabled=!this.pref||this.busy;
  this.updateAgent();
 }
 matches(row,key){
  if(key==='all')return true;
  if(key==='gray')return !!row.excluded;
  return !row.excluded&&!!row.citation===(key==='cited');
 }
 searched(row){
  if(!this.visible.has(row.id))return false;
  const needle=this.search.value.trim().toLocaleLowerCase();if(!needle)return true;
  const item=this.items.get(row.id);
  return ['title','firstCreator','date'].some(field=>String(item.getField(field)||'').toLocaleLowerCase().includes(needle));
 }
 filteredRows(){
  return this.ordered().filter(r=>this.searched(r)&&this.matches(r,this.filter));
 }
 setFilter(key){
  if(this.busy||this.drag||!this.filters[key]||this.filters[key].hidden||this.filter===key)return;
  this.filter=key;this.list.scrollTop=0;this.render();
 }
 message(text,kind=''){
  this.status.dataset.kind=kind;this.status.textContent=text;
 }
 assertCurrent(){if(this.closed||!this.pref||this.context()?.pref!==this.pref)throw new Error(this.t('分类已切换，请在当前分类中重试','Collection changed. Try again.'));if((Zotero.Prefs.get(this.pref)||'')!==this.raw)throw new Error(this.t('编排已在另一窗口更新，请重试','Order changed in another window. Try again.'));}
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
   },this.t('编排顺序已保存','Order saved'));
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
   row.excluded?this.t('已恢复编号','Numbering restored'):this.t('已暂停编号，文献与 Word 引文均保留','Excluded from numbering. Paper and citations kept.'));
 }
 undo(){
  if(!this.history.length)return;
  this.persist(this.history[this.history.length-1],false);this.history.pop();
  this.render();this.message(this.t('已撤销上一步编排','Last change undone'),'saved');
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
   this.label('gray',restore?this.t('恢复','Restore'):this.t('灰置','Exclude'),restore?this.t('恢复编号','Restore numbering'):this.t('暂停编号，保留原文献和引文','Exclude from numbering, keep the paper and citations'));
  }
  this.buttons.undo.disabled=disabled||!this.history.length;
  this.buttons.word.disabled=disabled;this.buttons['change-word'].disabled=disabled;this.buttons.mode.disabled=this.busy||!this.pref;
  this.buttons.up.hidden=this.buttons.down.hidden=this.buttons.gray.hidden=!chosen;
  this.buttons.undo.hidden=!this.history.length;
 }
 render(){
  if(this.closed)return;
  const t=(zh,en)=>this.t(zh,en);
  this.applyVisibility();
  const scroll=this.list.scrollTop,rows=this.ordered(),word=this.state.word;
  this.numbers=new Map(rows.filter(r=>!r.excluded).map((r,i)=>[r.id,i+1]));
  const visible=rows.filter(r=>this.searched(r));
  if(!word&&['cited','uncited'].includes(this.filter))this.filter='all';
  for(const [key,b] of Object.entries(this.filters)){
   b.hidden=!word&&['cited','uncited'].includes(key);
   b.setAttribute('aria-pressed',String(this.filter===key));b.classList.toggle('active',this.filter===key);
   b.counter.textContent=String(visible.filter(r=>this.matches(r,key)).length);
  }
  this.label('word',word?t('按 Word 更新','Refresh order'):t('关联 Word','Link Word'),word?t('按已保存正文的首次引用顺序更新编号','Update using first citation order'):t('选择带 Zotero 引文的 .docx 文档','Choose a Word document with Zotero citations'));
  this.filename.textContent=word?word.path.split(/[\\/]/).pop():'';
  this.filename.title=this.filename.textContent;
  const unmatched=word?.unknown?.length||0;
  this.unmatched.hidden=!unmatched;this.unmatched.textContent=unmatched?t('未匹配 '+unmatched+' 篇',unmatched+' unmatched'):'';
  const shown=visible.filter(r=>this.matches(r,this.filter));
  if(!shown.some(r=>r.id===this.selected))this.selected=null;
  let divider=false;
  const fragment=this.doc.createDocumentFragment();
  for(const row of shown){
   if(row.excluded&&!divider&&this.filter==='all'){
    this.element('div','pl-group',fragment,t('已灰置 · 暂不编号','Excluded from numbering'));divider=true;
   }
   const item=this.items.get(row.id),n=this.element('div','paper-row pl-row'+(row.excluded?' is-grayed pl-gray':row.citation?' is-cited':''),fragment);
   n.dataset.id=row.id;n.id='paperloop-row-'+item.id;n.setAttribute('role','option');n.setAttribute('aria-selected',String(this.selected===row.id));
   const order=this.element('span','col-order',n),grip=this.element('span','pl-grip',order);
   if(!row.excluded){this.icon(grip,'grip');grip.title=t('拖动调整顺序','Drag to reorder');}
   this.element('span','pl-num',order,row.excluded?'—':String(this.numbers.get(row.id)).padStart(2,'0'));
   const title=item.getField('title')||t('无标题','Untitled');
   const subject=this.element('span','col-title',n);
   if(word)this.element('span','cite-indicator'+(row.citation?' cited':''),subject);
   this.element('span','paper-title pl-title',subject,title).title=title;
   const author=item.getField('firstCreator')||'—';
   this.element('span','col-source pl-meta',n,author).title=author;
   this.element('span','col-year',n,String(item.getField('date')||'').match(/\d{4}/)?.[0]||'—');
   const usage=row.citation?(row.excluded?t('仍引用 ','Cited '):t('引用 ','Cited '))+row.citation:word?t('未引用','Uncited'):'';
   const badge=this.element('span','col-state',n);
   this.element('span','pl-usage state-tag'+(row.citation?' cited':row.excluded?' grayed':''),badge,usage).dataset.cited=String(!!row.citation);
  }
  if(!shown.length){
   const empty=this.element('div','pl-empty',fragment);
   this.icon(empty,'papers');
   const titles={all:t('当前列表没有文献','No papers here'),gray:t('暂无灰置文献','No excluded papers'),cited:t('没有已引用的文献','No cited papers'),uncited:t('没有未引用的文献','No uncited papers')};
   this.element('strong','',empty,titles[this.filter]);
   this.element('span','',empty,this.filter==='all'?t('清除搜索条件，或把文献加入这个分类。','Clear the filter or add papers to this collection.'):t('切换到「全部」查看当前分类的其他文献。','Choose All to see the other papers.'));
  }
  this.list.replaceChildren(fragment);this.list.scrollTop=scroll;this.updateSelection();
  this.message(word?t('拖动整行或按 Alt + ↑ / ↓ 调整顺序 · 编号按首次引用排序','Drag a row or use Alt + ↑ / ↓ · Numbers follow first citation order'):t('拖动整行或按 Alt + ↑ / ↓ 调整顺序 · 编排自动保存在本机','Drag a row or use Alt + ↑ / ↓ · Order is saved locally'));
 }
 async readWord(choose){
  const pref=this.pref;let path=choose?null:this.state.word?.path;
  if(!path){const {FilePicker}=ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');const picker=new FilePicker();picker.init(this.win,this.t('选择已保存的 Word 论文','Choose a saved manuscript'),picker.modeOpen);picker.appendFilter(this.t('Word 文档','Word documents'),'*.docx');if(await picker.show()!==picker.returnOK)return;path=picker.file;}
  this.status.textContent=this.t('正在读取 Word 引文…','Reading Word citations…');const result=await this.board.resolve(this.board.readDocx(path,this.win),this.libraryID);this.assertCurrent();if(this.pref!==pref)throw new Error(this.t('分类已切换，未更新原编排','Collection changed. Order kept.'));
  const outside=result.found.filter(r=>!this.items.has(r.id));result.found=result.found.filter(r=>this.items.has(r.id));
  if(!result.found.length)throw new Error(this.t('Word 引文未匹配当前分类，原顺序保留','No citations matched this collection. Order kept.'));
  this.persist(this.board.merge(this.state,result,path));this.filter='all';this.list.scrollTop=0;this.render();if(outside.length)this.status.textContent+=' · '+outside.length+this.t(' 篇引用不在当前分类，未自动加入',' citations outside this collection');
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
