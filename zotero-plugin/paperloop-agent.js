/* The queue is private to this Zotero process. Browser proof keys are separate
 * from the local CLI credential. No cookies, credentials or page data in results. */
var PaperLoopAgent = {
 path:'/paperloop/agent/v1', registered:false, menus:new Map(), session:null, inactivePhase:'disabled',
 createPath:'/connector/paperloop/agent-create',
 actions:['agent-status','collect','collection-job','collection-resume','collection-cancel'],
 random(bytes=16) {
  return Array.from(Cc['@mozilla.org/security/random-generator;1'].getService(Ci.nsIRandomGenerator)
   .generateRandomBytes(bytes),v=>v.toString(16).padStart(2,'0')).join('');
 },
 fail(...args){PaperLoopWorkbenchAPI.fail(...args);},
 register() {
  PaperLoopZoteroCompat.registerEndpoint(this.path,this.Endpoint);
  PaperLoopZoteroCompat.registerEndpoint(this.createPath,this.CreateEndpoint);
  Zotero.PaperLoopAgent=this;
  this.registered=true;this.starting=this.restore();
  for(const win of Zotero.getMainWindows?.()||[]) this.attach(win);
 },
 unregister() {
  this.registered=false;this.session=null;this.candidates.clear();this.inactivePhase='disabled';
  if(Zotero.PaperLoopAgent===this)delete Zotero.PaperLoopAgent;
  for(const win of [...this.menus.keys()]) this.detach(win);
  PaperLoopZoteroCompat.unregisterEndpoint(this.path,this.Endpoint);
  PaperLoopZoteroCompat.unregisterEndpoint(this.createPath,this.CreateEndpoint);
 },
 attach(win) {
  const popup=win.document.getElementById('menu_ToolsPopup');
  if(!popup||this.menus.has(win))return;
  const node=win.document.createXULElement('menuitem');
  const run=()=>{try{this.configure(win);}catch(e){win.alert(e.message);}};
  const show=()=>this.refresh(win);
  node.addEventListener('command',run);popup.addEventListener('popupshowing',show);
  popup.appendChild(node);
  this.menus.set(win,{node,popup,run,show,button:null,timer:null});
  this.refresh(win);
 },
 detach(win){
  const ui=this.menus.get(win);if(!ui)return;
  this.removeStatus(win,ui);
  ui.popup.removeEventListener('popupshowing',ui.show);
  ui.node.removeEventListener('command',ui.run);ui.node.remove();this.menus.delete(win);
 },
 removeStatus(win,ui){
  if(ui.timer!==null){win.clearInterval(ui.timer);ui.timer=null;}
  if(ui.button){
   ui.button.removeEventListener('click',ui.run);ui.button.remove();
   ui.button=ui.summary=ui.action=null;
  }
 },
 clock(ms,seconds=false){
  const d=new Date(ms),now=new Date(Date.now());
  const parts=[d.getHours(),d.getMinutes()];if(seconds)parts.push(d.getSeconds());
  return (d.toDateString()===now.toDateString()?'':(d.getMonth()+1)+'/'+d.getDate()+' ')+parts.map(n=>String(n).padStart(2,'0')).join(':');
 },
 status(s){
  const connected=!!s?.publicKey&&Date.now()-s.lastSeen<90000;
  if(s)this.sweep(s);
  const jobs=s?[...s.jobs.values()]:[];
  // A denial is a notice for the most recent attempt, never a site-wide blocker.
  // Claim order also handles retries of older jobs without reviving stale notices.
  const waiting=jobs.find(j=>['login_required','verification_required'].includes(j.state))?.state||
   (s?.jobs.get(s.lastClaimedJobID)?.state==='access_denied'?'access_denied':null);
  const phase=!s?this.inactivePhase:!s.publicKey?'pairing':
   jobs.some(j=>j.state==='running')?'running':s.paused||!s.collectionKey?'paused':!connected?'offline':waiting||'ready';
  return {phase,connected,waiting,paused:!!s?.paused,idle:!!s&&!s.collectionKey,mode:s?.mode||null,pairingExpiresAt:phase==='pairing'?new Date(s.codeUntil).toISOString():null};
 },
 describe(s){
  const {phase}=this.status(s);
  if(Zotero.Prefs?.get('paperloop.language')==='en'){
   if(!s)return {text:{expired:'Code expired',disconnected:'Disconnected'}[phase]||'Connect a browser'};
   const states={ready:'Ready',pairing:'Waiting for code',offline:'Waiting for browser',running:'Saving',
    login_required:'Sign-in required',paused:'Paused',verification_required:'Verification required',access_denied:'Access denied'};
   return {text:[states[phase],s.collectionName,s.mode==='remember'?'Remembered':'This session'].filter(Boolean).join(' · '),
    hint:'Manage collections in the Agent menu.',action:'Manage',attention:!['ready','running'].includes(phase)};
  }
  if(!s)return {text:{expired:'已过期 · 重新配对',disconnected:'已关闭 · 重新配对'}[phase]||'未开启 · 开始配对'};
  const name=Array.from(s.collectionName);
  const short=name.length>20?name.slice(0,19).join('')+'…':s.collectionName;
  const target=s.grants.size>1?s.grants.size+' 个分类 · 默认「'+short+'」':short;
  if(phase==='pairing'){
   const left=Math.max(0,Math.ceil((s.codeUntil-Date.now())/1000));
   const time=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
   return {text:'等待配对 · 剩余 '+time+' · '+target,action:'查看配对码',attention:true,
    hint:'请在浏览器 PaperLoop 侧栏点「Agent · 未开启 → 使用配对码」，粘贴后点「连接」。'};
  }
  const state={paused:'已暂停',ready:'等待任务',running:'正在收藏',offline:'等待浏览器连接',
   login_required:'等待网站登录',verification_required:'等待网站验证',access_denied:'网站拒绝访问'}[phase];
  const hint={paused:'在 Agent 菜单中恢复收藏或开启一个分类。',ready:'可以让本机 Agent 收藏知网、ScienceDirect、ACS 或 arXiv 文献。',
   running:'浏览器正在处理文献，请保持浏览器和 Zotero 打开。',
   offline:'请打开已配对的浏览器，检查 PaperLoop 扩展是否启用。',
   login_required:'请在已配对的浏览器完成机构登录，再让 Agent 继续原任务。',
   verification_required:'请在已配对的浏览器完成网站验证，再让 Agent 继续原任务。',
   access_denied:'请在已配对的浏览器打开论文页，检查网络和访问权限。恢复访问后可让 Agent 继续原任务。'}[phase];
  return {text:'已开启 · '+state+' · '+target+' · '+(s.mode==='remember'?'已记住浏览器':'本次 Zotero 使用期间'),
   action:'管理授权',attention:!['ready','running'].includes(phase),hint};
 },
 refresh(only){
  if(!this.menus.size)return;
  const s=this.active(),view=this.describe(s);
  for(const [win,ui] of this.menus){
   if(only&&only!==win)continue;
   try{
    if(win.closed){this.detach(win);continue;}
    const label=(Zotero.Prefs?.get('paperloop.language')==='en'?'PaperLoop · Agent · ':'PaperLoop · Agent 收藏授权 · ')+view.text+'…';
    if(ui.node.getAttribute('label')!==label)ui.node.setAttribute('label',label);
    if(!s){this.removeStatus(win,ui);continue;}
    if(ui.timer===null)ui.timer=win.setInterval(ui.show,1000);
    const anchor=win.document.getElementById('zotero-items-pane');
    if(!anchor?.parentNode)continue;
    if(!ui.button){
     const el=tag=>win.document.createElementNS('http://www.w3.org/1999/xhtml',tag);
     const button=ui.button=el('button');button.type='button';button.id='paperloop-agent-status';
     button.style.cssText='display:flex;align-items:center;gap:10px;flex:0 0 auto;min-width:0;box-sizing:border-box;color:CanvasText;border:0;border-block-end:1px solid color-mix(in srgb,CanvasText 16%,Canvas);padding:5px 10px;font:12px/1.4 system-ui;white-space:nowrap;cursor:pointer';
     ui.summary=el('span');ui.summary.style.cssText='min-width:0;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums';
     ui.action=el('span');ui.action.style.cssText='flex:none;margin-inline-start:auto;font-weight:600';
     button.append(ui.summary,ui.action);button.addEventListener('click',ui.run);
    }
    const slot=win.document.getElementById('paperloop-agent-slot');
    if(slot&&ui.button.parentNode!==slot){
     ui.button.style.cssText='';slot.appendChild(ui.button);
    }else if(!slot&&!ui.button.isConnected)anchor.parentNode.insertBefore(ui.button,anchor);
    ui.button.setAttribute('data-attention',String(!!view.attention));
    const summary='Agent · '+view.text;
    if(ui.summary.textContent!==summary){
     ui.summary.textContent=summary;ui.action.textContent=view.action;
     ui.button.title=(s.grants.size>1?'默认收藏到':'收藏到')+'「'+s.collectionName+'」\n'+view.hint+
       '\n在左侧选择同一文库的其他分类，再点此处添加或设为默认。';
     if(!slot)ui.button.style.backgroundColor='color-mix(in srgb,'+(view.attention?'#d09524':'#20866a')+' 12%,Canvas)';
    }
   }catch(e){Zotero.logError(e);}
  }
 },
 selectedCollections(win){
  const pane=win.ZoteroPane;
  // Zotero 10's singular getter throws when the user Ctrl-selects several rows.
  if(typeof pane?.getSelectedCollections==='function')return pane.getSelectedCollections()||[];
  const single=pane?.getSelectedCollection?.();return single?[single]:[];
 },
 scopeText(s){
  const targets=this.destinations(s),extra=targets.filter(d=>!d.isDefault);
  const names=extra.slice(0,6).map(d=>'「'+d.collectionName+'」'+(d.available===false?'（不可用）':'')).join('、');
  const summary=extra.length?'共 '+targets.length+' 个分类，默认「'+s.collectionName+'」'+
   (names?'。其他分类为'+names+(extra.length>6?'等':''):''):'授权分类为「'+s.collectionName+'」';
  return summary+'。Agent 可按指定分类保存，未指定时使用默认分类。';
 },
 selectionAction(s,selected){
  if(!selected.length)return null;
  if(selected.some(c=>c.libraryID!==s.libraryID))return {hint:'要添加分类，请先在左侧选择同一文库中的分类。'};
  const added=selected.filter(c=>!s.grants.has(c.key));
  if(added.length){
   const label=added.length===1?'添加当前分类':'添加选中的 '+added.length+' 个分类';
   const names=added.slice(0,6).map(c=>'「'+c.name+'」').join('、')+(added.length>6?'等':'');
   return {label,hint:'当前选中未授权的分类为'+names+'。添加后即可让 Agent 收藏到这里。',collections:added};
  }
  if(selected.length===1&&selected[0].key!==s.collectionKey)
   return {label:'设为默认分类',hint:'将「'+selected[0].name+'」设为默认分类只会影响新任务。',collections:selected,makeDefault:true};
  return null;
 },
 configure(win) {
  const controller=Zotero.PaperLoopWorkbench?.controllers?.get(win);
  if(controller?.openAgent){controller.openAgent();return;}
  const active=this.active(),selected=this.selectedCollections(win);
  const action=active&&this.selectionAction(active,selected);
  const hint=action?.hint||'在左侧选择同一文库的其他分类，再点状态栏即可添加分类或设为默认。';
  if(active?.publicKey){
   const ps=Services.prompt,view=this.describe(active);
   const flags=(ps.BUTTON_POS_0+ps.BUTTON_POS_1+(action?.label?ps.BUTTON_POS_2:0))*ps.BUTTON_TITLE_IS_STRING+ps.BUTTON_POS_1_DEFAULT;
   const choice=ps.confirmEx(win,'PaperLoop · 管理 Agent 收藏',
    view.text+'\n'+view.hint+'\n\n'+this.scopeText(active)+'\n'+hint+'\n\n关闭授权会清除本次任务，已保存的文献会保留。正在写入的附件可能仍会保存。',
    flags,'关闭授权','返回',action?.label||null,null,{});
   if(choice===0&&this.session===active)this.revoke();
   if(choice===2&&action?.collections)this.include(active,action.collections,!!action.makeDefault);
   return;
  }
  if(!active&&!selected.length)throw new Error('请先在 Zotero 左侧选中可写的文献分类。支持多选的版本可按 Ctrl 选择同一文库的多个分类。');
  // Reopening the prompt must not reset the lifetime, failed attempts, or target.
  const s=active||this.begin(selected[0],selected.slice(1));
  const value={value:s.code},checked={value:false};
  const accepted=Services.prompt.prompt(win,'PaperLoop · 等待浏览器配对',
   '复制下方配对码，点「确定」。配对码将在 '+this.clock(s.codeUntil,true)+' 过期。\n\n打开普通网页的 PaperLoop 侧栏，点左下角「Agent · 未开启 → 使用配对码」，粘贴后点「连接」。也可以右键扩展图标，点「PaperLoop · Agent 菜单」。\n\n'+this.scopeText(s)+'\n'+hint+'\n\n连接有效至退出 Zotero。点文献列表上方的 Agent 状态栏管理或关闭授权。点「取消」停止配对。',
   value,action?.label||null,checked);
  if(!accepted && this.session===s)this.revoke();
  if(accepted&&checked.value&&action?.collections)this.include(s,action.collections,!!action.makeDefault);
 },
 // A signed announcement can only advertise a browser. Permission to write
 // starts with an explicit choice in Zotero, bound to this key and origin.
 trustPref:'paperloop.agent.trust.v1', candidates:new Map(),
 validOrigin(value){return typeof value==='string'&&/^chrome-extension:\/\/[a-p]{32}$/.test(value);},
 identity(origin,jwk){
  if(!this.validOrigin(origin)||!jwk||![jwk.x,jwk.y].every(v=>typeof v==='string'&&/^[\w-]{43}$/.test(v)))
   this.fail(400,'BAD_PUBLIC_KEY','无法验证浏览器');
  return PaperLoopWorkbenchAPI.digest([origin,jwk.x,jwk.y].join('|'));
 },
 async importKey({x,y}){
  return Zotero.getMainWindow().crypto.subtle.importKey('jwk',
   {kty:'EC',crv:'P-256',x,y},{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 },
 availableBrowsers(){
  for(const [id,entry] of this.candidates)if(Date.now()-entry.lastSeen>75000)this.candidates.delete(id);
  return [...this.candidates.values()].map(({id,browser})=>({id,browser}));
 },
 async discover(origin,data){
  const id=this.identity(origin,data.publicKey);
  this.availableBrowsers();
  if(this.session?.publicKey&&this.session.id!==id)return {ok:true,approved:false};
  const jwk={x:data.publicKey.x,y:data.publicKey.y};
  const key=this.candidates.get(id)?.publicKey||this.session?.publicKey||await this.importKey(jwk);
  const candidate=this.candidates.get(id)||{id,origin,jwk,publicKey:key,nonces:new Map()};
  const body=await this.verify(candidate,origin,data,true);
  if(!this.registered||body.action!=='discover'||!['Edge','Chrome','Chromium'].includes(body.browser))
   this.fail(400,'INVALID_MESSAGE','无法识别浏览器');
  const s=this.active();
  if(s?.publicKey){
   // A discovery packet is never a claim. The next signed request must
   // contain this process's new channel, including after a Zotero restart.
   return s.id===id&&s.channel?{ok:true,approved:true,channel:s.channel}:{ok:true,approved:false};
  }
  if(this.candidates.size<8||this.candidates.has(id)){
   candidate.browser=body.browser;
   this.candidates.set(id,candidate);
  }
  return {ok:true,approved:false};
 },
 connect(id,collections,mode){
  if(this.active()||!this.availableBrowsers().some(b=>b.id===id))
   this.fail(409,'STALE_BROWSER','浏览器已离线，请打开浏览器再试');
  if(!collections.length)this.fail(400,'NO_COLLECTION','请先选择文献分类');
  const candidate=this.candidates.get(id);
  const s=this.begin(collections[0],collections.slice(1),mode);
  Object.assign(s,candidate,{channel:this.random(),code:null,lastSeen:0});
  this.candidates.clear();this.changed(s);return s;
 },
 remember(s){
  // Store only the public identity and the explicitly granted scope. Never
  // persist a pairing code, URL, job, ticket, private key or signed request.
  if(!Zotero.Prefs)return;
  if(s?.mode!=='remember'||!s.publicKey||!s.channel){
   if(Zotero.Prefs.get(this.trustPref))Zotero.Prefs.clear(this.trustPref);
   return;
  }
  const {origin,jwk,browser,libraryID,collectionKey,paused}=s;
  const grants=[...s.grants.values()].map(({collectionKey,targetID,enabled})=>({collectionKey,targetID,enabled}));
  Zotero.Prefs.set(this.trustPref,JSON.stringify({origin,jwk,browser,libraryID,collectionKey,paused,grants}));
 },
 async restore(){
  const raw=Zotero.Prefs?.get(this.trustPref);
  if(!raw)return;
  try{
   const saved=JSON.parse(raw),{origin,jwk,browser,libraryID,collectionKey,grants}=saved;
   const id=this.identity(origin,jwk),publicKey=await this.importKey(jwk);
   if(!this.registered||this.session||Zotero.Prefs.get(this.trustPref)!==raw)return;
   if(!Number.isSafeInteger(libraryID)||!Array.isArray(grants)||!grants.length)throw new Error('Invalid grant');
   const s=this.newSession(libraryID,'remember');
   Object.assign(s,{id,origin,jwk,publicKey,browser,paused:saved.paused===true,code:null,channel:this.random()});
   for(const d of grants){
    const dest={libraryID,collectionKey:d.collectionKey,targetID:d.targetID,enabled:d.enabled===true};
    try{this.validateTarget(dest);s.grants.set(dest.collectionKey,dest);}catch(_){}
   }
   if(!s.grants.size){this.remember(null);return;}
   this.chooseDefault(s,collectionKey);this.session=s;this.changed(s);
  }catch(error){Zotero.logError(error);}
 },
 newSession(libraryID,mode){
  return {libraryID,mode:mode==='remember'?'remember':'session',expiresAt:null,paused:false,
   code:this.random(4).toUpperCase(),codeUntil:Date.now()+300000,attempts:0,lastSeen:0,
   grants:new Map(),jobs:new Map(),requests:new Map(),nonces:new Map(),revision:0};
 },
 begin(collection,extras=[],mode='session') {
  if(!this.registered||!PaperLoopWorkbenchAPI.token)this.fail(503,'AGENT_UNAVAILABLE','本机接口尚未启动');
  const s=this.newSession(collection.libraryID,mode);
  this.addGrants(s,[collection,...extras],true);
  this.session=s;this.refresh();return s;
 },
 chooseDefault(s,key=s.collectionKey){
  const selected=s.grants.get(key);
  const dest=selected?.enabled?selected:[...s.grants.values()].find(d=>d.enabled);
  s.collectionKey=dest?.collectionKey||'';s.collectionName=dest?.collectionName||'';s.targetID=dest?.targetID||'';
 },
 changed(s){
  s.revision++;this.remember(s);this.refresh();
 },
 setMode(s,mode){
  if(!s||this.active()!==s||!['remember','session'].includes(mode)||s.publicKey&&!s.channel)
   this.fail(409,'STALE_GRANT','请重新连接此浏览器');
  s.mode=mode;this.changed(s);
 },
 control(s,body){
  if(!s||this.active()!==s)this.fail(409,'STALE_GRANT','授权已结束');
  if(body.op==='pause'&&typeof body.value==='boolean')s.paused=body.value;
  else{
   const d=s.grants.get(body.key);
   if(!d)this.fail(403,'TARGET_NOT_AUTHORIZED','该分类未授权');
   if(body.op==='default'){
    this.target(s,d.collectionKey);this.chooseDefault(s,d.collectionKey);
   }else if(body.op==='enable'&&typeof body.value==='boolean'){
    if(body.value)this.validateTarget(d);
    d.enabled=body.value;
    if(!d.enabled){
     // Never redirect queued work. A write past the commit boundary may
     // already have succeeded and must not be retried without checking.
     for(const j of s.jobs.values()){
      if(j.collectionKey!==body.key||!['queued','running','login_required','verification_required'].includes(j.state))continue;
      Object.assign(j,{state:j.state==='running'&&j.committing?'uncertain':'cancelled',
       reason:'COLLECTION_DISABLED',lease:null,createTicket:null,updated:Date.now()});
     }
    }
    this.chooseDefault(s);
   }else this.fail(400,'INVALID_MESSAGE','操作无效');
  }
  this.changed(s);
 },
 recent(s){
  return [...s.jobs.values()].reverse().sort((a,b)=>(b.updated||0)-(a.updated||0)).slice(0,2)
   .map(j=>({state:j.state,retried:!!j.retried,site:j.site,title:j.title||'',collectionName:s.grants.get(j.collectionKey)?.collectionName||'',
    hasPDF:!!j.hasPDF,itemKey:j.itemKey||null,updated:j.updated||0}));
 },
 // Only Zotero's local selection UI may expand a grant. A job keeps its own
 // collection key even if the user switches the default while it runs.
 addGrants(s,collections,makeDefault){
  if(!Array.isArray(collections)||!collections.length)this.fail(400,'NO_COLLECTION','请先选择文献分类');
  const additions=collections.map(c=>{
   if(!c||c.libraryID!==s.libraryID)this.fail(403,'LIBRARY_MISMATCH','请在同一文库内选择分类');
   const dest={libraryID:c.libraryID,collectionKey:c.key,collectionName:c.name,targetID:'C'+c.id};
   this.validateTarget(dest);
   const existing=s.grants.get(c.key);
   if(existing&&existing.targetID!==dest.targetID)this.fail(409,'TARGET_UNAVAILABLE','分类已更改，请重新授权');
   dest.enabled=true;return dest;
  });
  for(const dest of additions)s.grants.set(dest.collectionKey,dest);
  this.chooseDefault(s,makeDefault?additions[0].collectionKey:s.collectionKey);
 },
 include(s,collections,makeDefault=false){
  if(!s||this.active()!==s)this.fail(409,'STALE_GRANT','授权已结束，请重新配对');
  this.addGrants(s,collections,makeDefault);
  this.changed(s);
 },
 destinations(s){
  return [...s.grants.values()].map(dest=>{
   let available=true;
   try{this.validateTarget(dest);if(dest.collectionKey===s.collectionKey)s.collectionName=dest.collectionName;}catch(_){available=false;}
   return {...dest,isDefault:dest.collectionKey===s.collectionKey,...(!available?{available:false}:{})};
  });
 },
 revoke(phase='disconnected'){this.session=null;this.candidates.clear();this.remember(null);this.inactivePhase=phase;this.refresh();},
 active(){
  const s=this.session;
  if(s&&!s.publicKey&&Date.now()>=s.codeUntil)this.revoke('expired');
  return this.session;
 },
 validateTarget(dest) {
  const lib=Zotero.Libraries.get(dest.libraryID);
  const c=lib&&Zotero.Collections.getByLibraryAndKey(dest.libraryID,dest.collectionKey);
  if(!lib?.editable||!['user','group'].includes(lib.libraryType)||!c||c.deleted||
    c.libraryID!==dest.libraryID||c.key!==dest.collectionKey||'C'+c.id!==dest.targetID)
   this.fail(409,'TARGET_UNAVAILABLE','授权分类已删除或不可写，请从 Zotero 选择其他分类');
  dest.collectionName=c.name;return c;
 },
 target(s,key=s.collectionKey) {
  const dest=s.grants.get(key);
  if(!dest)this.fail(403,'TARGET_NOT_AUTHORIZED','请先在 Zotero 的 Agent 菜单中添加该分类');
  if(!dest.enabled)this.fail(403,'COLLECTION_DISABLED','该分类已关闭，请在 Agent 菜单中重新开启');
  const c=this.validateTarget(dest);
  if(key===s.collectionKey)s.collectionName=c.name;
  return c;
 },
 sweep(s) {
  for(const j of s.jobs.values())if(j.state==='running'&&Date.now()>=j.started+300000){
   j.state=j.committing?'uncertain':'failed';j.reason='BROWSER_TIMEOUT';j.lease=null;
  }
 },
 blocker(s,j) {
  if(j.state!=='queued')return null;
  return [...s.jobs.values()].find(other=>other.site===j.site&&
   ['login_required','verification_required'].includes(other.state));
 },
 view(s,j) {
  const blocked=this.blocker(s,j);
  return {ok:true,jobID:j.id,state:j.state,retried:!!j.retried,site:j.site,libraryID:s.libraryID,collectionKey:j.collectionKey,
   collectionName:s.grants.get(j.collectionKey)?.collectionName,openPageOnly:!!j.openPageOnly,
   ...(blocked?{blockedBy:blocked.id,blockedReason:blocked.state}:{}),
   itemKey:j.itemKey||null,hasPDF:!!j.hasPDF,hasSnapshot:!!j.hasSnapshot,reason:j.reason||null};
 },
 requeue(j) {
  if(!['metadata_only','login_required','verification_required','access_denied','unrecognized','page_changed','failed'].includes(j.state))
   this.fail(409,'NOT_RESUMABLE','当前任务不可重新执行，请核对任务状态');
  j.priority=true;j.state='queued';j.retried=false;j.reason=null;j.committing=false;j.lease=null;
 },
 command(data) {
  const s=this.active();
  if(data.action==='agent-status')return {ok:true,enabled:!!s&&!s.paused&&!!s.collectionKey,paired:!!s?.publicKey,
   ...this.status(s),
   ...(s?{collections:this.destinations(s),libraryID:s.libraryID,collectionKey:s.collectionKey,collectionName:s.collectionName,expiresAt:null}: {})};
  if(!s?.publicKey)this.fail(403,'PAIRING_REQUIRED','请在 Zotero 的 PaperLoop 菜单中连接浏览器');
  this.sweep(s);
  const getJob=id=>{
   const j=s.jobs.get(id);if(!j)this.fail(404,'JOB_NOT_FOUND','本次授权中没有该任务');return j;
  };
  if(data.action==='collection-job')return this.view(s,getJob(data.jobID));
  if(typeof data.requestID!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(data.requestID))this.fail(400,'REQUEST_ID_REQUIRED','缺少有效请求编号');
  const signature=PaperLoopWorkbenchAPI.digest(JSON.stringify(data)),prev=s.requests.get(data.requestID);
  if(prev){
   if(prev.signature!==signature)this.fail(409,'REQUEST_ID_REUSED','请求编号已被其他命令使用');
   return {...this.view(s,getJob(prev.id)),replayed:true};
  }
  if(data.action!=='collection-cancel'&&(s.paused||!s.collectionKey))this.fail(409,'AGENT_PAUSED','收藏已暂停，请在 Agent 菜单中恢复');
  if(s.requests.size>=512)s.requests.delete(s.requests.keys().next().value);
  let j;
  if(data.action==='collect'){
   const collectionKey=data.collectionKey===undefined?s.collectionKey:data.collectionKey;
   this.target(s,collectionKey);
   const article=PaperLoopAgentURL.parse(data.url);
   if(!article)this.fail(400,'UNSUPPORTED_ARTICLE','仅支持知网、ScienceDirect、ACS 或 arXiv 的 HTTPS 论文详情链接');
   if(Object.keys(data).some(k=>!['action','requestID','url','doi','collectionKey','openPageOnly'].includes(k))||
      ('openPageOnly' in data&&typeof data.openPageOnly!=='boolean'))this.fail(400,'INVALID_FIELDS','请提供文献链接，可附加 DOI 和已授权的分类标识');
   const openPageOnly=data.openPageOnly===true;
   const doi=data.doi===undefined?'':data.doi;
   if(typeof doi!=='string'||doi.length>256||(doi&&!/^10\.\d{4,9}\/[^\s<>"\\]+$/i.test(doi)))this.fail(400,'INVALID_DOI','请提供准确的 DOI 或省略该参数');
   if(article.acsDOI&&doi&&doi.toLowerCase()!==article.acsDOI)this.fail(409,'DOI_CONFLICT','DOI 与 ACS 文章链接不一致');
   j=[...s.jobs.values()].find(x=>x.key===article.key&&x.collectionKey===collectionKey&&x.state!=='cancelled');
   if(j && doi && doi.toLowerCase()!==j.doi)this.fail(409,'DOI_CONFLICT','同一文献已有不同的 DOI 校验条件');
   if(!j){
    if(s.jobs.size>=100){
     const oldest=[...s.jobs.values()].find(row=>['saved','cancelled'].includes(row.state));
     if(!oldest)this.fail(429,'QUEUE_FULL','队列已满，请处理或取消待办任务');
     s.jobs.delete(oldest.id);
    }
    j={...article,id:this.random(),state:'queued',doi:article.acsDOI||doi.toLowerCase(),collectionKey,openPageOnly};
    s.jobs.set(j.id,j);
   }else if(openPageOnly&&j.state!=='saved'){
    if(['running','queued'].includes(j.state)){
     if(!j.openPageOnly)this.fail(409,'JOB_IN_PROGRESS','已有普通收藏任务，请先核对该任务状态');
    }else{
     // Keep the original parent, collection and DOI. A replayed request ID
     // never reaches this branch, so only a new user request resumes the job.
     this.requeue(j);
     j.openPageOnly=true;
    }
   }
  }else{
   j=getJob(data.jobID);
   if(data.action==='collection-cancel'){
    if(j.committing&&j.state==='running'||['saved','uncertain'].includes(j.state))this.fail(409,'WRITE_STARTED','已开始或完成写入，请查询任务并核对文库');
    j.state='cancelled';j.lease=null;j.reason=null;
   }else if(data.action==='collection-resume'){
    this.target(s,j.collectionKey);
    this.requeue(j);
   }else this.fail(400,'UNKNOWN_ACTION','未知任务操作');
  }
  j.updated=Date.now();s.requests.set(data.requestID,{signature,id:j.id});this.refresh();return this.view(s,j);
 },
 bytes(hex) {
  if(typeof hex!=='string'||!/^[a-f0-9]{128}$/.test(hex))this.fail(403,'INVALID_SIGNATURE','签名无效');
  return Uint8Array.from(hex.match(/../g),v=>parseInt(v,16));
 },
 async verify(s,origin,data,announcement=false) {
  const subtle=Zotero.getMainWindow().crypto.subtle;
  if(!s.publicKey||s.origin!==origin||typeof data.payload!=='string'||data.payload.length>2048)
   this.fail(403,'PAIRING_REQUIRED','请重新配对');
  const valid=await subtle.verify({name:'ECDSA',hash:'SHA-256'},s.publicKey,this.bytes(data.signature),new TextEncoder().encode(data.payload));
  if(!valid||!announcement&&s!==this.active())this.fail(403,'INVALID_SIGNATURE','签名或授权无效');
  let body;
  try{body=JSON.parse(data.payload);}catch(_){this.fail(400,'INVALID_MESSAGE','消息格式错误');}
  const now=Date.now();
  if(!body||!Number.isSafeInteger(body.at)||Math.abs(now-body.at)>30000||
    typeof body.nonce!=='string'||!/^[0-9a-f]{32}$/.test(body.nonce)||s.nonces.has(body.nonce))
   this.fail(403,'STALE_MESSAGE','消息已过期或已处理');
  if(!announcement&&s.channel&&s.channel!==body.channel)this.fail(403,'STALE_SESSION','连接已更新');
  for(const [k,until] of s.nonces)if(now>until)s.nonces.delete(k);
  s.nonces.set(body.nonce,body.at+30000);s.lastSeen=now;return body;
 },
 async pair(s,origin,data) {
  if(s.publicKey||Date.now()>=s.codeUntil||s.pairing)this.fail(403,'PAIRING_REQUIRED','请重新生成配对码');
  if(data.code!==s.code){
   if(++s.attempts>=5)this.revoke();
   this.fail(403,'BAD_CODE','配对码无效');
  }
  const jwk=data.publicKey;
  const id=this.identity(origin,jwk);
  s.pairing=true;
  try {
   const key=await this.importKey(jwk);
   if(s!==this.active())this.fail(403,'PAIRING_REQUIRED','配对码已过期');
   s.publicKey=key;s.origin=origin;s.lastSeen=Date.now();s.code=null;
   s.jwk={x:jwk.x,y:jwk.y};s.id=id;s.browser=['Edge','Chrome','Chromium'].includes(data.browser)?data.browser:'Chromium';
   if(data.protocol===2)s.channel=this.random();
   else s.mode='session';
   this.candidates.clear();this.changed(s);
   return this.info(s);
  }finally{s.pairing=false;}
 },
 info(s){
  this.refresh();
  return {ok:true,collections:this.destinations(s),collectionName:s.collectionName,expiresAt:null,
   channel:s.channel,mode:s.mode,revision:s.revision,paused:s.paused,idle:!s.collectionKey,
   recent:this.recent(s),waiting:this.status(s).waiting};
 },
 async browser(origin,data){
  if(!this.validOrigin(origin))this.fail(403,'EXTENSION_REQUIRED','仅接受配对浏览器');
  if(this.starting)await this.starting;
  if(data.action==='discover')return this.discover(origin,data);
  const s=this.active();
  if(!s)this.fail(403,'PAIRING_REQUIRED','请在 Zotero 的 Agent 菜单中连接浏览器');
  if(data.action==='pair')return this.pair(s,origin,data);
  const body=await this.verify(s,origin,data);
  if(s!==this.active())this.fail(403,'PAIRING_REQUIRED','请重新配对');
  if(body.action==='disconnect'){this.revoke();return {ok:true};}
  this.sweep(s);
  if(body.action==='control'&&s.channel){
   if(body.revision!==s.revision)this.fail(409,'STALE_GRANT','授权已更新');
   this.control(s,body);return this.info(s);
  }
  if(body.action==='status')return this.info(s);
  if(body.action==='claim'){
   if(s.paused||!s.collectionKey)return {...this.info(s),job:null};
   const jobs=[...s.jobs.values()];
   const available=jobs.filter(j=>{
    if(j.state!=='queued'||this.blocker(s,j))return false;
    // Never send an open-tab-only job to an older worker that would open a tab.
    if(j.openPageOnly&&body.openPageOnly!==true){j.state='failed';j.reason='BROWSER_UPDATE_REQUIRED';return false;}
    try{this.target(s,j.collectionKey);}catch(_){j.state='failed';j.reason='TARGET_MISMATCH';return false;}
    return true;
   });
   const j=jobs.some(j=>j.state==='running')?null:available.find(j=>j.priority)||available[0];
   if(!j)return {...this.info(s),job:null};
   s.lastClaimedJobID=j.id;
   j.state='running';j.updated=j.started=Date.now();j.lease=this.random();j.committing=false;j.createTicket=null;j.priority=false;
   const shared=jobs.find(other=>other.key===j.key&&other.itemKey&&other.state!=='uncertain');
   return {...this.info(s),job:{id:j.id,lease:j.lease,libraryID:s.libraryID,targetID:s.grants.get(j.collectionKey).targetID,
    url:j.url,doi:j.doi||undefined,openPageOnly:!!j.openPageOnly,previousItemKey:j.itemKey||j.createdKey||shared?.itemKey||undefined}};
  }
  const j=s.jobs.get(body.jobID);
  if(!j||j.state!=='running'||!j.lease||j.lease!==body.lease)this.fail(409,'STALE_JOB','任务已变更');
  if(body.action==='authorize'){
   this.target(s,j.collectionKey);
   if(j.committing)this.fail(409,'WRITE_STARTED','任务已进入写入阶段');
   j.committing=true;j.createTicket=this.random();return {ok:true,createTicket:j.createTicket};
  }
  if(body.action!=='report'||!['saved','metadata_only','login_required','verification_required','access_denied','unrecognized','page_changed','failed','uncertain'].includes(body.state))
   this.fail(400,'INVALID_REPORT','任务结果无效');
  if(j.reporting)this.fail(409,'REPORT_PENDING','结果核对中');
  j.reporting=true;j.createTicket=null;
  try{
   const result=await this.finish(s,j,body);
   if(s!==this.active())this.fail(403,'PAIRING_REQUIRED','连接已断开');
   j.retried=body.retried===true;
   j.updated=Date.now();return {...this.info(s),...result};
  }
  finally{j.reporting=false;this.refresh();}
 },
 async finish(s,j,body){
  const reasons=['INVALID_JOB','TAB_UNAVAILABLE','PAGE_NOT_OPEN','LOAD_TIMEOUT','LOGIN_REQUIRED','VERIFICATION_REQUIRED',
   'ACCESS_DENIED','PAGE_CHANGED','NO_TRANSLATOR','UNSUPPORTED_ITEM','DOI_MISMATCH','ITEM_CONFLICT',
   'TARGET_MISMATCH','AUTHORIZATION_EXPIRED','ZOTERO_UNAVAILABLE','SAVE_UNCONFIRMED','NO_PDF_LINK',
   'DOWNLOAD_DISABLED','FILES_NOT_EDITABLE','PDF_FAILED','PDF_TOO_LARGE','PDF_UNAVAILABLE','PDF_NOT_AVAILABLE'];
  const reason=reasons.includes(body.reason)?body.reason:null;
  const current=()=>s===this.active()&&j.lease===body.lease&&j.state==='running';
  if(body.itemKey||['saved','metadata_only'].includes(body.state)){
   if(!j.committing||typeof body.itemKey!=='string'||!/^[A-Z0-9]{8}$/.test(body.itemKey)||
      (j.itemKey&&j.itemKey!==body.itemKey)||(j.createdKey&&j.createdKey!==body.itemKey))this.fail(409,'INVALID_ITEM','文献身份未确认');
   const target=this.target(s,j.collectionKey);
   const item=await Zotero.Items.getByLibraryAndKeyAsync(s.libraryID,body.itemKey);
   if(!item||item.deleted||!item.isRegularItem()||item.libraryID!==s.libraryID||
     !item.getCollections().includes(target.id)||
     (j.doi&&PaperLoopDOIBridge.normalizeDOI(item.getField('DOI'))!==j.doi)){
    if(current())Object.assign(j,{state:'uncertain',reason:'ITEM_CONFLICT',lease:null});
    return {ok:true};
   }
   const pdf=await PaperLoopDOIBridge.findUsablePDF(item);
   let hasPDF=false;
   if(pdf)try{
    const path=await pdf.getFilePathAsync();
    const prefix=path&&await IOUtils.read(path,{maxBytes:5});
    hasPDF=!!prefix&&Array.from(prefix).join(',')==='37,80,68,70,45';
   }catch(_){}
   const hasSnapshot=!!await PaperLoopDOIBridge.findUsableSnapshot(item);
   if(!current())this.fail(409,'STALE_JOB','核对期间任务已变更');
   const state=hasPDF?'saved':(['saved','metadata_only'].includes(body.state)?'metadata_only':body.state);
   Object.assign(j,{itemKey:item.key,title:String(item.getField?.('title')||'').replace(/<[^>]*>/g,'').slice(0,240),state,hasPDF,hasSnapshot,lease:null,reason:hasPDF?null:reason||'PDF_UNAVAILABLE'});
  }else{
   Object.assign(j,{state:body.state,reason,lease:null});
   if(j.committing&&body.state==='failed'){j.state='uncertain';j.reason='SAVE_UNCONFIRMED';}
  }
  return {ok:true};
 },
 // Standard /connector/saveItems starts in the UI selection. Bind the native
 // session to the authorized collection before any item is created instead.
 async create(request){
  const s=this.active(),data=request.data;
  if(!s?.publicKey||request.headers?.origin!==s.origin||typeof data?.createTicket!=='string'||
   !/^[a-f0-9]{32}$/.test(data.createTicket))this.fail(403,'INVALID_TICKET','未授权的任务');
  this.sweep(s);
  const j=[...s.jobs.values()].find(j=>j.state==='running'&&j.committing&&j.createTicket===data.createTicket);
  if(!j||j.itemKey||j.createdKey)this.fail(403,'INVALID_TICKET','任务已变更');
  this.target(s,j.collectionKey);
  const targetID=s.grants.get(j.collectionKey).targetID;
  const raw=Array.isArray(data.items)&&data.items.length===1?data.items[0]:null;
  if(JSON.stringify(data).length>524288||PaperLoopAgentURL.parse(data.uri)?.key!==j.key||
    typeof data.sessionID!=='string'||!/^[A-Za-z0-9]{24}$/.test(data.sessionID)||
    !raw||typeof raw.title!=='string'||!raw.title.trim()||
    !['journalArticle','conferencePaper','bookSection','thesis','report','preprint'].includes(raw.itemType)||
    !['number','string'].includes(typeof raw.id)||!String(raw.id)||String(raw.id).length>4096||
    (j.doi&&PaperLoopDOIBridge.normalizeDOI(raw.DOI)!==j.doi))
   this.fail(400,'INVALID_METADATA','文献信息与任务不符');
  const item={};
  for(const [k,v] of Object.entries(raw)){
   if(['id','itemType','creators','tags'].includes(k)||
     (/^[a-zA-Z][a-zA-Z0-9]*$/.test(k)&&typeof v==='string'&&Zotero.ItemFields.getID(k)))item[k]=v;
  }
  Object.assign(item,{title:raw.title,url:j.url,attachments:[],notes:[]});
  j.createTicket=null;
  const sessionID=data.sessionID;
  const session=Zotero.Server.Connector.SessionManager.create(sessionID,'saveItems',{
   data:{sessionID,uri:j.url,items:[item]},headers:{}
  });
  try{
   await session.update(targetID);
   if(this.active()!==s||j.state!=='running')this.fail(409,'STALE_JOB','授权已变更');
   this.target(s,j.collectionKey);
   await session.saveItems(targetID);
   const parent=session.getItemByConnectorKey(item.id);
   if(!parent?.isRegularItem()||parent.libraryID!==s.libraryID||!parent.getCollections().includes(Number(targetID.slice(1))))
    this.fail(409,'ITEM_CONFLICT','请核对收藏结果');
   j.createdKey=parent.key;
   return {ok:true};
  }catch(error){session.remove?.();throw error;}
 },
 async request(request,create=false){
  const reply=(status,data)=>[status,'application/json',JSON.stringify(data)];
  try {
   const data=request.data;
   if(create)return reply(201,await this.create(request));
   if(!data||typeof data!=='object'||JSON.stringify(data).length>8192)this.fail(400,'INVALID_MESSAGE','请求格式错误');
   return reply(200,await this.browser(request.headers?.origin,data));
  }catch(e){
   if(!e.status)Zotero.logError(e);
   return reply(e.status||500,{ok:false,error:e.status?e.code:'INTERNAL_ERROR'});
  }
 }
};
PaperLoopAgent.Endpoint=function(){};
PaperLoopAgent.Endpoint.prototype={supportedMethods:['POST'],supportedDataTypes:['application/json'],permitBookmarklet:false,
 init(request){return PaperLoopAgent.request(request);}
};
PaperLoopAgent.CreateEndpoint=function(){};
PaperLoopAgent.CreateEndpoint.prototype={supportedMethods:['POST'],supportedDataTypes:['application/json'],permitBookmarklet:false,
 init(request){return PaperLoopAgent.request(request,true);}
};
