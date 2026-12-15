/* Service worker only. Page scripts and the local CLI never receive this private key. */
(() => {
 const alarm='paperloop-agent-wake', optionURL=chrome.runtime.getURL('preferences/preferences.html');
 const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
 let active=null,busy=false,progress='',connecting=false,waiting=null,lastReason;
 let database,storageFailed=false;
 // Only the expanded, closed sidebar can request the granted destinations.
 function indicator(){
  if(storageFailed)return {phase:'storage_failed'};
  if(!active||expired(active))return {phase:'off'};
  const phase=progress==='running'?'running':progress==='offline'||progress==='check_target'?progress:
   active.paused||active.idle?'paused':waiting==='login_required'?'login':waiting==='verification_required'?'verification':
   waiting==='access_denied'?'access_denied':progress==='connected'?'on':'connecting';
  return {phase,expiresAt:active.expiresAt};
 }
 function badge(){
  const {phase,expiresAt}=indicator(),until=expiresAt?new Date(expiresAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
  const [text,color,title]=({
   off:['P','#4F6EA6','Agent 未开启'],
   paused:['Ⅱ','#8C6519','Agent 已暂停'],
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
  if(language==='en'){
   const state={off:'off',paused:'paused',on:'ready',running:'saving',login:'sign in',verification:'verification required',
    access_denied:'access denied',storage_failed:'storage unavailable',check_target:'check collection',offline:'waiting for Zotero',connecting:'connecting'};
   return {text,color,title:'PaperLoop · Toggle reading sidebar\nAgent · '+state[phase]+' · Right-click to manage'};
  }
  return {text,color,title:'PaperLoop：打开/收起文献侧栏\n'+title+(until?' · '+until+' 到期':'')+' · 右键管理'};
 }
 let language='zh';
 const menuLabel=()=>language==='en'?'PaperLoop · Agent menu':'PaperLoop · Agent 菜单';
 const localize=(zh,en)=>language==='en'?en:zh;
 globalThis.PaperLoopAgentUI=Object.freeze({badge,menuLabel,localize});
 function setLanguage(value){
  language=value==='en'?'en':'zh';published='';publish();
  chrome.contextMenus?.update?.('paperloop-agent-options',{title:menuLabel()})?.catch?.(()=>{});
  chrome.contextMenus?.update?.('paperloop-save-image',{title:localize('添加图片到 PaperLoop','Add image to PaperLoop')})?.catch?.(()=>{});
 }
 chrome.storage?.onChanged?.addListener((changes,area)=>{
  if(area==='local'&&changes['paperloop:language:v1'])setLanguage(changes['paperloop:language:v1'].newValue);
 });
 let published='';
 function publish(){
  const current=indicator(),snapshot=JSON.stringify(current);
  if(snapshot===published)return;
  published=snapshot;
  chrome.tabs.query({url:['http://*/*','https://*/*']}).then(tabs=>{
   for(const tab of tabs){
    if(tab.incognito||tab.id<0)continue;
    chrome.action.getBadgeText({tabId:tab.id}).then(old=>{
     if(snapshot!==published||!['P','ON','▶','?','…','Ⅱ'].includes(old))return;
     const b=badge(),tabId=tab.id;
     return Promise.all([chrome.action.setBadgeText({tabId,text:b.text}),
      chrome.action.setBadgeBackgroundColor({tabId,color:b.color}),chrome.action.setTitle({tabId,title:b.title})]);
    }).catch(()=>{});
   }
  }).catch(()=>{});
 }
 async function stored(value,key='paired'){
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
    const op=value===undefined?table.get(key):value?table.put(value,key):table.delete(key);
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
   if(res.status===403)throw new Error(body.action==='pair'?'BAD_CODE':'PAIRING_REQUIRED');
   if(!res.ok)throw new Error(res.status===409?'JOB_CONFLICT':'OFFLINE');
   const data=await res.json();
   if(data.ok!==true)throw new Error('OFFLINE');
   return data;
  }finally{clearTimeout(timer);}
 }
 const supportsDiscovery=/^[a-p]{32}$/.test(chrome.runtime.id);
 const browserName=()=>/\bEdg\//.test(globalThis.navigator?.userAgent||'')?'Edge':
  /\bChrome\//.test(globalThis.navigator?.userAgent||'')?'Chrome':'Chromium';
 let identity,advertised=false,nextDiscovery=0,epoch=0;
 async function createIdentity(){
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const {x,y}=await crypto.subtle.exportKey('jwk',keys.publicKey);
  const origin='chrome-extension://'+chrome.runtime.id;
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode([origin,x,y].join('|')));
  return {privateKey:keys.privateKey,publicKey:{x,y},fingerprint:hex(new Uint8Array(hash)).slice(0,6).toUpperCase()};
 }
 async function localIdentity(){
  if(!identity){
   identity=(async()=>{
    const previous=await stored(undefined,'identity');
    if(previous)return previous;
    const created=await createIdentity();
    await stored(created,'identity');
    return created;
   })();
  }
  return identity;
 }
 async function signed(session,body){
  const discovery=body.action==='discover';
  const payload=JSON.stringify({...body,channel:session.channel,at:Date.now(),nonce:hex(crypto.getRandomValues(new Uint8Array(16)))});
  const proof=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},session.privateKey,new TextEncoder().encode(payload));
  const fields=discovery?{action:'discover',publicKey:session.publicKey}:{};
  return post(session.base,{...fields,payload,signature:hex(new Uint8Array(proof))});
 }
 function update(s,data){
  if(Number.isInteger(s.revision)&&Number.isInteger(data.revision)&&data.revision<s.revision)return;
  for(const k of ['collectionName','collections','expiresAt','channel','mode','revision','paused','idle','recent']){
   if(k in data)s[k]=data[k];
  }
  if('waiting' in data)waiting=data.waiting;
 }
 async function accept(s,data){
  // Keep only the connection proof. Names and task history stay in memory.
  const {privateKey,base,channel,expiresAt}=Object.assign(s,{channel:data.channel,expiresAt:data.expiresAt});
  try{await stored({privateKey,base,channel,expiresAt});}
  catch(e){try{await signed(s,{action:'disconnect'});}catch(_){}throw e;}
  update(s,data);active=s;progress='connected';lastReason=undefined;arm();publish();
 }
 async function discover(){
  if(!supportsDiscovery||connecting||storageFailed||Date.now()<nextDiscovery)return;
  const ticket=epoch;
  nextDiscovery=Date.now()+4000;
  try{
   const proof=await localIdentity();
   const s={...proof,base:base()};
   const response=await signed(s,{action:'discover',browser:browserName()});
   advertised=true;
   if(!response.approved||!response.channel||active||ticket!==epoch||connecting)return;
   s.channel=response.channel;
   const info=await signed(s,{action:'status'});
   if(!active&&ticket===epoch&&!connecting)await accept(s,info);
  }catch(_){advertised=false;nextDiscovery=Date.now()+10000;}
 }
 async function clear(session,reason='revoked'){
  if(session!==active)return;
  ++epoch;active=null;progress='';waiting=null;lastReason=reason;nextDiscovery=0;publish();
  await stored(null);
  if(reason==='disconnected'||reason==='disconnect_unconfirmed'){
   identity=null;await stored(null,'identity');
  }
 }
 const expired=s=>!!s?.expiresAt&&Date.now()>=s.expiresAt;
 function arm(){chrome.alarms.create(alarm,{periodInMinutes:0.5});}
 const ready=Zotero.initDeferred.promise.then(async()=>{
  if(chrome.storage?.local)setLanguage((await chrome.storage.local.get('paperloop:language:v1'))['paperloop:language:v1']);
  active=await stored();
  if(active?.channel&&supportsDiscovery)await localIdentity();
  if(expired(active))await clear(active,'expired');
  if(active)progress='connecting';
  if(active||supportsDiscovery)arm();
  publish();
 });
 async function tick(){
  await ready;
  if(busy||connecting||storageFailed)return;
  busy=true;
  const s=active;
  try{
   if(!s)return await discover();
   if(expired(s))return await clear(s,'expired');
   const r=await signed(s,{action:'claim',openPageOnly:true});
   if(active!==s)return;
   update(s,r);
   progress=s.collections?.find(c=>c.isDefault)?.available===false?'check_target':'connected';
   const j=r.job;
   if(!j)return;
   progress='running';publish();
   const {lease,...job}=j;
   const rpc=fields=>signed(s,{jobID:j.id,lease,...fields});
   const authorize=async()=>{
    if(active!==s||expired(s))return false;
    try{
     const auth=await rpc({action:'authorize'});
     return auth.ok===true&&active===s&&auth.createTicket||false;
    }catch(_){return false;}
   };
   let result;
   try{result=await PaperLoopRunAgentJob(job,authorize);}
   catch(_){result={state:'uncertain',reason:'SAVE_UNCONFIRMED'};}
   if(active===s){
    const reported=await rpc({action:'report',state:result.state,itemKey:result.itemKey,reason:result.reason,retried:result.retried===true});
    if(active===s){
     // Current Zotero returns the verified status, including higher-priority
     // login or verification requests for another site.
     update(s,reported);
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
 async function info(){
  const proof=identity&&await identity;
  const details={browser:browserName(),fingerprint:proof?.fingerprint,advertised};
  return active?{ok:true,connected:true,collectionName:active.collectionName,collections:active.collections,expiresAt:active.expiresAt,
   mode:active.mode,revision:active.revision,paused:!!active.paused,idle:!!active.idle,
   recent:(active.recent||[]).map(({title,hasPDF,site,collectionName,state,retried})=>({title,hasPDF,site,collectionName,state,retried})),
   progress,waiting,...details}:{ok:true,connected:false,lastReason,...details};
 }
 async function handle(message){
  await ready;
  if(storageFailed)throw new Error('STORAGE_FAILED');
  if(expired(active))await clear(active,'expired');
  if(message.command==='status'){
   if(!active&&message.refresh){nextDiscovery=0;await tick();}
   return info();
  }
  if(message.command==='control'){
   const s=active;
   if(!s?.channel||!['pause','enable','default'].includes(message.op))throw new Error('PAIRING_REQUIRED');
   if(message.revision!==s.revision)throw new Error('JOB_CONFLICT');
   const response=await signed(s,{action:'control',op:message.op,key:message.key,value:message.value,revision:s.revision});
   if(s!==active)throw new Error('PAIRING_REQUIRED');
   update(s,response);publish();return info();
  }
  if(message.command==='disconnect'){
   const s=active;
   if(s){
    let reason='disconnected';
    try{await signed(s,{action:'disconnect'});}catch(e){reason='disconnect_unconfirmed';}
    await clear(s,reason);
   }
   return info();
  }
  if(message.command!=='pair'||active||connecting||!/^[0-9A-F]{8}$/.test(message.code))throw new Error('BAD_CODE');
  connecting=true;++epoch;
  try{
   const proof=supportsDiscovery?await localIdentity():await createIdentity();
   const url=base();
   const pair=await post(url,{action:'pair',code:message.code,publicKey:proof.publicKey,browser:browserName(),protocol:2});
   await accept({...proof,base:url},pair);return info();
  }finally{connecting=false;}
 }
 chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message?.type==='paperloop-agent-indicator'&&sender.id===chrome.runtime.id&&sender.frameId===0&&
     sender.tab&&!sender.tab.incognito&&/^https?:\/\//i.test(sender.url)){
   if(message.command==='open'){
    chrome.tabs.sendMessage(sender.tab.id,{type:'paperloop-agent-open'},{frameId:0}).then(()=>respond({ok:true}),()=>respond({ok:false}));
   }else if(message.command==='status'){
    ready.then(()=>respond(indicator()),()=>respond(storageFailed?indicator():{phase:'unavailable'}));
   }else return;
   return true;
  }
  if(sender.id!==chrome.runtime.id||sender.frameId!==0||sender.tab?.incognito)return;
  const menu=message?.type==='paperloop-agent-menu'&&sender.tab&&/^https?:\/\//i.test(sender.url);
  const options=message?.type==='paperloop-agent-settings'&&sender.url?.split('#')[0]===optionURL;
  if(!menu&&!options)return;
  handle(message).then(value=>{respond(value);tick().catch(()=>{});},e=>respond({ok:false,
   error:['PAIRING_REQUIRED','BAD_CODE','LOCAL_ONLY','STORAGE_FAILED','JOB_CONFLICT'].includes(e.message)?e.message:'OFFLINE'}));
  return true;
 });
 const wake=()=>tick().catch(()=>{});
 chrome.alarms.onAlarm.addListener(a=>{if(a.name===alarm)wake();});
 setInterval(wake,4000);
 ready.then(wake,()=>{});
})();
