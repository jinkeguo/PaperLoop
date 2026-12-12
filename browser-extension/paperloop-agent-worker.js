/* Service worker only. Page scripts and the local CLI never receive this private key. */
(() => {
 const alarm='paperloop-agent-wake', optionURL=chrome.runtime.getURL('preferences/preferences.html');
 const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
 let active=null,busy=false,progress='',connecting=false,waiting=null,lastReason;
 let database,storageFailed=false;
 // The sidebar can show a short state and open the trusted options page.
 // It never receives collection names, pairing codes or the signing key.
 function indicator(){
  if(storageFailed)return {phase:'storage_failed'};
  if(!active||active.expiresAt<=Date.now())return {phase:'off'};
  const phase=progress==='running'?'running':progress==='offline'||progress==='check_target'?progress:
   waiting==='login_required'?'login':waiting==='verification_required'?'verification':
   waiting==='access_denied'?'access_denied':progress==='connected'?'on':'connecting';
  return {phase,expiresAt:active.expiresAt};
 }
 function badge(){
  const {phase,expiresAt}=indicator(),until=expiresAt?new Date(expiresAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
  const [text,color,title]=({
   off:['P','#4F6EA6','Agent 未开启'],
   connecting:['…','#8C6519','Agent 正在连接'],
   on:['ON','#18775B','Agent 已开启，等待任务'],
   running:['▶','#136449','Agent 正在收藏'],
   login:['?','#975715','Agent 等待网站登录'],
   verification:['?','#975715','Agent 等待网站验证'],
   access_denied:['?','#975715','网站拒绝访问，请打开论文页检查网络和访问权限'],
   storage_failed:['?','#975715','Agent 本地存储不可用，请检查浏览器配置路径后重新加载扩展'],
   check_target:['?','#975715','请检查 Agent 授权分类'],
   offline:['…','#8C6519','Agent 等待 Zotero 连接']
  })[phase];
  return {text,color,title:'PaperLoop：打开/收起文献侧栏\n'+title+(until?' · '+until+' 到期':'')+' · 右键管理'};
 }
 const openOptions=()=>chrome.tabs.create({url:optionURL+'#paperloop-agent'});
 globalThis.PaperLoopAgentUI=Object.freeze({badge,openOptions});
 let published='';
 function publish(){
  const current=indicator(),snapshot=JSON.stringify(current);
  if(snapshot===published)return;
  published=snapshot;
  chrome.tabs.query({url:['http://*/*','https://*/*']}).then(tabs=>{
   for(const tab of tabs){
    if(tab.incognito||tab.id<0)continue;
    chrome.action.getBadgeText({tabId:tab.id}).then(old=>{
     if(snapshot!==published||!['P','ON','▶','?','…'].includes(old))return;
     const b=badge(),tabId=tab.id;
     return Promise.all([chrome.action.setBadgeText({tabId,text:b.text}),
      chrome.action.setBadgeBackgroundColor({tabId,color:b.color}),chrome.action.setTitle({tabId,title:b.title})]);
    }).catch(()=>{});
   }
  }).catch(()=>{});
 }
 async function stored(value){
  try{
   // Start opening only when the result is being awaited. Surface both open
   // and transaction failures without falling back to a less secure store.
   if(!database)database=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('paperloop-agent-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('sessions');
    req.onsuccess=()=>storageFailed?req.result.close():resolve(req.result);
    req.onerror=req.onblocked=()=>reject(new Error('STORAGE_FAILED'));
   });
   return await new Promise((resolve,reject)=>{
    const tx=database.transaction('sessions',value===undefined?'readonly':'readwrite'),table=tx.objectStore('sessions');
    const op=value===undefined?table.get('paired'):value?table.put(value,'paired'):table.delete('paired');
    tx.oncomplete=()=>resolve(op.result);
    tx.onabort=tx.onerror=()=>reject(new Error('STORAGE_FAILED'));
   });
  }catch(_){
   storageFailed=true;publish();
   throw new Error('STORAGE_FAILED');
  }
 }
 function base(){
  const url=Zotero.Prefs.get('connector.url');
  if(!/^http:\/\/127\.0\.0\.1:[0-9]{1,5}\/$/.test(url))throw new Error('LOCAL_ONLY');
  return url;
 }
 async function post(url,body){
  if(base()!==url)throw new Error('LOCAL_ONLY');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{
   const res=await fetch(url+'paperloop/agent/v1',{method:'POST',redirect:'error',cache:'no-store',
    credentials:'omit',headers:{'Content-Type':'application/json','Zotero-Allowed-Request':'1'},
    body:JSON.stringify(body),signal:controller.signal});
   if(res.status===403)throw new Error('PAIRING_REQUIRED');
   if(!res.ok)throw new Error(res.status===409?'JOB_CONFLICT':'OFFLINE');
   const data=await res.json();
   if(data.ok!==true)throw new Error('OFFLINE');
   return data;
  }finally{clearTimeout(timer);}
 }
 async function signed(session,body){
  const payload=JSON.stringify({...body,at:Date.now(),nonce:hex(crypto.getRandomValues(new Uint8Array(16)))});
  const proof=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},session.privateKey,new TextEncoder().encode(payload));
  return post(session.base,{payload,signature:hex(new Uint8Array(proof))});
 }
 async function clear(session,reason='revoked'){
  if(session!==active)return;
  active=null;progress='';waiting=null;lastReason=reason;chrome.alarms.clear(alarm);publish();
  await stored(null);
 }
 function arm(){
  chrome.alarms.create(alarm,{periodInMinutes:1});
 }
 const ready=Zotero.initDeferred.promise.then(async()=>{
  active=await stored();
  if(active && active.expiresAt<=Date.now())await clear(active,'expired');
  if(active){progress='connecting';arm();}
  publish();
 });
 async function tick(){
  await ready;
  const s=active;
  if(!s||connecting)return;
  if(Date.now()>=s.expiresAt)return clear(s,'expired');
  if(busy)return;
  busy=true;
  try{
   const r=await signed(s,{action:'claim',openPageOnly:true});
   if(active!==s)return;
   if(typeof r.collectionName==='string')s.collectionName=r.collectionName;
   if(Array.isArray(r.collections))s.collections=r.collections;
   if('waiting' in r)waiting=r.waiting;
   progress=s.collections?.find(c=>c.isDefault)?.available===false?'check_target':'connected';
   const j=r.job;
   if(!j)return;
   progress='running';publish();
   const {lease,...job}=j;
   const rpc=fields=>signed(s,{jobID:j.id,lease,...fields});
   const authorize=async()=>{
    if(active!==s||s.expiresAt<=Date.now())return false;
    try{
     const auth=await rpc({action:'authorize'});
     return auth.ok===true&&active===s&&auth.createTicket||false;
    }catch(_){return false;}
   };
   let result;
   try{result=await PaperLoopRunAgentJob(job,authorize);}
   catch(_){result={state:'uncertain',reason:'SAVE_UNCONFIRMED'};}
   if(active===s){
    const reported=await rpc({action:'report',state:result.state,itemKey:result.itemKey,reason:result.reason});
    if(active===s){
     // Current Zotero returns the verified status, including higher-priority
     // login or verification requests for another site.
     waiting='waiting' in reported?reported.waiting:
      ['login_required','verification_required','access_denied'].includes(result.state)?result.state:null;
     progress='connected';
    }
   }
  }catch(e){
   if(active===s){
    if(e.message==='PAIRING_REQUIRED')await clear(s);
    else progress=e.message==='JOB_CONFLICT'?'check_target':'offline';
   }
  }finally{busy=false;publish();}
 }
 function info(){
  return active?{ok:true,connected:true,collectionName:active.collectionName,collections:active.collections,expiresAt:active.expiresAt,progress,waiting}
    :{ok:true,connected:false,lastReason};
 }
 async function handle(message){
  await ready;
  if(storageFailed)throw new Error('STORAGE_FAILED');
  if(active&&active.expiresAt<=Date.now())await clear(active,'expired');
  if(message.command==='status')return info();
  if(message.command==='disconnect'){
   const s=active;
   if(s){
    let reason='disconnected';
    try{await signed(s,{action:'disconnect'});}catch(e){if(e.message!=='PAIRING_REQUIRED')reason='disconnect_unconfirmed';}
    await clear(s,reason);
   }
   return info();
  }
  if(message.command!=='pair'||active||connecting||!/^[0-9A-F]{8}$/.test(message.code))throw new Error('BAD_CODE');
  connecting=true;
  try{
   const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
   const publicKey=await crypto.subtle.exportKey('jwk',keys.publicKey),url=base();
   const pair=await post(url,{action:'pair',code:message.code,publicKey});
   const s={privateKey:keys.privateKey,base:url,collectionName:pair.collectionName,collections:pair.collections,expiresAt:pair.expiresAt};
   try{await stored(s);}catch(e){try{await signed(s,{action:'disconnect'});}catch(_){}throw e;}
   active=s;progress='connected';waiting=null;lastReason=undefined;arm();publish();return info();
  }finally{connecting=false;}
 }
 chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message?.type==='paperloop-agent-indicator'&&sender.id===chrome.runtime.id&&sender.frameId===0&&
     sender.tab&&!sender.tab.incognito&&/^https?:\/\//i.test(sender.url)){
   if(message.command==='open'){
    openOptions().then(()=>respond({ok:true}),()=>respond({ok:false}));
   }else if(message.command==='status'){
    ready.then(()=>respond(indicator()),()=>respond(storageFailed?indicator():{phase:'unavailable'}));
   }else return;
   return true;
  }
  if(message?.type!=='paperloop-agent-settings'||sender.id!==chrome.runtime.id||
      sender.url?.split('#')[0]!==optionURL||sender.frameId!==0)return;
  handle(message).then(value=>{respond(value);tick().catch(()=>{});},e=>respond({ok:false,
   error:['PAIRING_REQUIRED','BAD_CODE','LOCAL_ONLY','STORAGE_FAILED'].includes(e.message)?e.message:'OFFLINE'}));
  return true;
 });
 const wake=()=>tick().catch(()=>{});
 chrome.alarms.onAlarm.addListener(a=>{if(a.name===alarm)wake();});
 setInterval(wake,4000);
 ready.then(wake,()=>{});
})();
