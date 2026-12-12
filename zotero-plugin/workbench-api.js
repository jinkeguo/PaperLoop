/* Local CLI bridge. It only changes PaperLoop's collection-scoped preferences. */
var PaperLoopWorkbenchAPI = {
 path:'/paperloop/cli/v1', token:null, pending:Promise.resolve(), histories:new Map(), receipts:new Map(),
 fail(status,code,message){const e=new Error(message);e.status=status;e.code=code;throw e;},
 async register(){
  const bytes=Cc['@mozilla.org/security/random-generator;1'].getService(Ci.nsIRandomGenerator).generateRandomBytes(32);
  this.token=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const file=Services.dirsvc.get('ProfD',Ci.nsIFile).clone();file.append('paperloop-cli.json');
  this.discoveryPath=file.path;
  const port=Number(Zotero.Prefs.get('httpServer.port')||23119);
  await IOUtils.writeJSON(file.path,{protocol:1,pluginVersion:'0.5.14',host:'127.0.0.1',port,path:this.path,token:this.token},{tmpPath:file.path+'.tmp'});
  file.permissions=0o600;
  PaperLoopZoteroCompat.registerEndpoint(this.path,this.Endpoint);
 },
 unregister(){this.token=null;this.histories.clear();this.receipts.clear();PaperLoopZoteroCompat.unregisterEndpoint(this.path,this.Endpoint);},
 digest(text){const bytes=new TextEncoder().encode(text),hash=Cc['@mozilla.org/security/hash;1'].createInstance(Ci.nsICryptoHash);hash.init(hash.SHA256);hash.update(bytes,bytes.length);return Array.from(hash.finish(false),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');},
 authorized(headers){
  const h=Object.fromEntries(Object.entries(headers||{}).map(([k,v])=>[k.toLowerCase(),String(v)]));
  if('origin' in h||'sec-fetch-site' in h)return false;
  const supplied=h['x-paperloop-cli-token'];if(!this.token||!supplied||supplied.length!==this.token.length)return false;
  let mismatch=0;for(let i=0;i<this.token.length;i++)mismatch|=this.token.charCodeAt(i)^supplied.charCodeAt(i);return mismatch===0;
 },
 async request(request){
  const reply=(status,data)=>[status,'application/json',JSON.stringify(data)];
  if(!this.authorized(request.headers))return reply(403,{ok:false,error:'FORBIDDEN',message:'CLI 凭据无效或请求来自网页'});
  const token=this.token;
  const task=async()=>{
   try{if(!token||this.token!==token)this.fail(503,'STOPPED','插件已停止或重启');return reply(200,await this.dispatch(request.data||{},token));}
   catch(e){if(!e.status)Zotero.logError(e);return reply(e.status||500,{ok:false,error:e.code||'INTERNAL_ERROR',message:e.status?e.message:'编排操作失败，未确认保存；请重新读取状态'});}
  };
  const result=this.pending.then(task,task);this.pending=result.then(()=>{},()=>{});return result;
 },
 async snapshot(data){
  const libraryID=data.libraryID,collectionKey=data.collectionKey;
  if(!Number.isInteger(libraryID)||libraryID<=0||typeof collectionKey!=='string'||!(/^[A-Z0-9]{8}$/.test(collectionKey)||collectionKey==='library'))this.fail(400,'TARGET_REQUIRED','请明确指定 libraryID 和 collectionKey（整个文库使用 library）');
  const library=Zotero.Libraries.get(libraryID);if(!library||!['user','group'].includes(library.libraryType))this.fail(404,'LIBRARY_NOT_FOUND','找不到文库');
  let collection=null,members;
  if(collectionKey==='library')members=await Zotero.Items.getAll(libraryID,true,false);
  else{collection=Zotero.Collections.getByLibraryAndKey(libraryID,collectionKey);if(!collection||collection.deleted)this.fail(404,'COLLECTION_NOT_FOUND','找不到该文库中的分类');await collection.loadDataType('childItems');members=collection.getChildItems();}
  const items=new Map(members.filter(i=>!i.deleted&&i.isRegularItem()).map(i=>[PaperLoopWorkbench.identity(i),i]));
  const pref='paperloop.workbench.v1.'+libraryID+'.'+collectionKey,raw=Zotero.Prefs.get(pref)||'';
  let state;try{state=PaperLoopWorkbench.load(pref);}catch(_){this.fail(409,'INVALID_SAVED_STATE','原编排无法读取，未覆盖');}
  if(!state||!Array.isArray(state.rows)||state.rows.some(r=>!r||typeof r.id!=='string')||new Set(state.rows.map(r=>r.id)).size!==state.rows.length)this.fail(409,'INVALID_SAVED_STATE','原编排记录无效，未覆盖');
  const known=new Set(state.rows.map(r=>r.id));
  for(const [id,item] of items)if(!known.has(id))state.rows.push({id,key:item.key,libraryID:item.libraryID,title:item.getField('title'),excluded:false,citation:null});
  return {pref,raw,state,items,libraryID,collectionKey,collectionName:collection?.name||library.name||'我的文库',revision:this.revision(state,items)};
 },
 revision(state,items){return this.digest(JSON.stringify([state,[...items.keys()].sort()]));},
 output(snap,extra={}){
  const members=snap.state.rows.filter(r=>snap.items.has(r.id)),rows=[...members.filter(r=>!r.excluded),...members.filter(r=>r.excluded)];let number=0;
  const history=this.histories.get(snap.pref)||[],top=history.at(-1);
  return {ok:true,protocol:1,libraryID:snap.libraryID,collectionKey:snap.collectionKey,collectionName:snap.collectionName,revision:snap.revision,canUndo:!!top&&top.after===snap.raw&&top.revision===snap.revision,
   rows:rows.map(r=>({itemKey:snap.items.get(r.id).key,title:snap.items.get(r.id).getField('title'),number:r.excluded?null:++number,excluded:!!r.excluded,firstCitation:r.citation??null})),...extra};
 },
 async targets(){
  const libraries=[];for(const lib of Zotero.Libraries.getAll()){
   if(!['user','group'].includes(lib.libraryType))continue;
   if(!lib.getDataLoaded('collection'))await Zotero.Collections.loadAll(lib.libraryID);
   libraries.push({libraryID:lib.libraryID,name:lib.name||'我的文库',collections:Zotero.Collections.getByLibrary(lib.libraryID,true).filter(c=>!c.deleted).map(c=>({key:c.key,name:c.name,parentKey:c.parentKey||null}))});
  }return {ok:true,protocol:1,libraries};
 },
 async dispatch(data,token=this.token){
  if(typeof data!=='object'||Array.isArray(data)||JSON.stringify(data).length>256*1024)this.fail(400,'INVALID_REQUEST','请求格式或大小无效');
  const agent=typeof PaperLoopAgent!=='undefined'&&PaperLoopAgent?.registered ? PaperLoopAgent : null;
  if(data.action==='status')return {ok:true,protocol:1,pluginVersion:'0.5.14',zoteroVersion:Zotero.version,actions:['targets','list','move','reorder','gray','restore','undo',...(agent?agent.actions:[])]};
  if(agent && agent.actions.includes(data.action))return agent.command(data);
  if(data.action==='targets')return this.targets();
  if(!['list','move','reorder','gray','restore','undo'].includes(data.action))this.fail(400,'UNKNOWN_ACTION','未知操作');
  const mutation=data.action!=='list';let signature;
  if(mutation){
   if(typeof data.requestID!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(data.requestID))this.fail(400,'REQUEST_ID_REQUIRED','写入请求需要唯一 requestID');
   signature=JSON.stringify(data);const old=this.receipts.get(data.requestID);
   if(old){if(old.signature!==signature)this.fail(409,'REQUEST_ID_REUSED','同一 requestID 不能用于不同操作');return {...old.result,replayed:true};}
  }
  const snap=await this.snapshot(data);if(!mutation)return this.output(snap);
  if(typeof data.revision!=='string'||data.revision!==snap.revision)this.fail(409,'REVISION_CONFLICT','编排已改变，请重新读取列表再操作');
  if(!token||this.token!==token)this.fail(503,'STOPPED','插件已停止或重启');
  if([...PaperLoopWorkbench.controllers.values()].some(c=>c.pref===snap.pref&&(c.busy||c.syncing||c.drag)))this.fail(409,'UI_BUSY','界面正在操作该分类，请稍后重试');
  const next=JSON.parse(JSON.stringify(snap.state)),rows=next.rows.filter(r=>snap.items.has(r.id)),active=rows.filter(r=>!r.excluded);
  const ids=keys=>{if(!Array.isArray(keys)||!keys.length||keys.length>10000||new Set(keys).size!==keys.length||keys.some(k=>typeof k!=='string'||!/^[A-Z0-9]{8}$/.test(k)))this.fail(400,'INVALID_ITEMS','itemKeys 必须是非空、不重复的条目 key 列表');const result=keys.map(k=>snap.libraryID+':'+k);if(result.some(id=>!snap.items.has(id)))this.fail(404,'ITEM_NOT_IN_SCOPE','条目不在指定分类中');return result;};
  let history=this.histories.get(snap.pref)||[],undoing=false;
  if(data.action==='gray'||data.action==='restore'){const chosen=new Set(ids(data.itemKeys));for(const row of rows)if(chosen.has(row.id))row.excluded=data.action==='gray';}
  if(data.action==='move'){
   const [id]=ids([data.itemKey]),at=active.findIndex(r=>r.id===id);if(at<0)this.fail(409,'ITEM_EXCLUDED','请先恢复该文献，再排序');
   if((data.direction!==undefined)===(data.position!==undefined))this.fail(400,'INVALID_MOVE','指定 direction 或 position，不能同时指定');
   let position;if(data.direction!==undefined){if(!['up','down'].includes(data.direction))this.fail(400,'INVALID_MOVE','direction 只能是 up 或 down');position=Math.min(active.length,Math.max(1,at+1+(data.direction==='up'?-1:1)));}
   else{position=data.position;if(!Number.isInteger(position)||position<1||position>active.length)this.fail(400,'INVALID_POSITION','position 必须在采用文献的编号范围内');}
   const other=active.filter(r=>r.id!==id);PaperLoopWorkbench.move(next.rows,id,other[position-1]?.id);
  }
  if(data.action==='reorder'){
   const order=ids(data.itemKeys);if(order.length!==active.length||order.some(id=>!active.some(r=>r.id===id)))this.fail(400,'INCOMPLETE_ORDER','重排必须列出全部采用中的文献，不能包含灰置文献');
   const rank=new Map(order.map((id,i)=>[id,i]));next.rows=[...active.sort((a,b)=>rank.get(a.id)-rank.get(b.id)),...next.rows.filter(r=>!rank.has(r.id))];
  }
  if(data.action==='undo'){
   const last=history.at(-1);if(!last)this.fail(409,'NOTHING_TO_UNDO','本次 Zotero 启动后没有可撤销的命令行操作');
   if(last.after!==snap.raw||last.revision!==snap.revision)this.fail(409,'UNDO_CONFLICT','后续已有界面或其他改动，不能覆盖撤销');
   Object.keys(next).forEach(k=>delete next[k]);Object.assign(next,JSON.parse(JSON.stringify(last.before)));undoing=true;
  }
  if((Zotero.Prefs.get(snap.pref)||'')!==snap.raw)this.fail(409,'REVISION_CONFLICT','保存前编排发生变化，请重试');
  const changed=JSON.stringify(next)!==JSON.stringify(snap.state);
  if(changed){
   PaperLoopWorkbench.save(snap.pref,next);const after=Zotero.Prefs.get(snap.pref)||'',revision=this.revision(next,snap.items);
   if(undoing)history.pop();else{if(history.at(-1)&&history.at(-1).after!==snap.raw)history=[];history.push({before:snap.state,after,revision});if(history.length>20)history.shift();}
   this.histories.set(snap.pref,history);snap.state=next;snap.raw=after;snap.revision=revision;
   await Promise.all([...PaperLoopWorkbench.controllers.values()].filter(c=>c.pref===snap.pref).map(async c=>{c.dirty=true;try{await c.sync(true);}catch(e){c.error(e);}}));
  }
  const result=this.output(snap,{changed});this.receipts.set(data.requestID,{signature,result});if(this.receipts.size>200)this.receipts.delete(this.receipts.keys().next().value);return result;
 }
};
PaperLoopWorkbenchAPI.Endpoint=function(){};
PaperLoopWorkbenchAPI.Endpoint.prototype={supportedMethods:['POST'],supportedDataTypes:['application/json'],permitBookmarklet:false,init(request){return PaperLoopWorkbenchAPI.request(request);}};
