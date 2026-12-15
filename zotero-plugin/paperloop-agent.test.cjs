'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {webcrypto,randomBytes,createHash}=require('node:crypto');
const source=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
assert.equal(source('paperloop-agent-url.js'),source('../browser-extension/paperloop-agent-url.js'));
const parser=require('./paperloop-agent-url.js');
const sd='https://www.sciencedirect.com/science/article/pii/S0957417424010339';
const cn='https://kns.cnki.net/kcms2/article/abstract?v=abc123Qw%2B%2Fw%3D%3D';
for(const url of [sd.replace('https','http'),sd.replace('www.','user@'),sd.replace('.com/','.com.local/'),
    'https://localhost/','https://kns.cnki.net/','https://www.sciencedirect.com/search',
    cn.replace('.net/','.net:4321/'),cn+'&v=nope',cn.replace('v=','dbcode='),cn.replace('v=','%76='),
    cn.replace('.net/','.net\\@invalid/'),cn.replace('kns.','kns.evil.'),null,{},sd+'/pdf'])assert.equal(parser.parse(url),null);
assert.equal(parser.parse(sd.replace('/pii/','/abs/pii/')+'?tracking=123').url,sd);
assert.equal(parser.parse(cn+'&redirect=https://bad.example/').url,cn);
assert.equal(parser.parse('https://kns8.cnki.net/kcms/detail/detail.aspx?dbcode=CJFD&filename=ABC123').key,'cnki:CJFD:ABC123');
for(const url of ['https://arxiv.org/pdf/1706.03762','https://arxiv.org/abs/1700.03762','https://arxiv.org/abs/1706.03762v0',
 'https://arxiv.org/abs/1810.04805/extra','https://arxiv.org.evil.invalid/abs/1810.04805'])assert.equal(parser.parse(url),null);
assert.equal(parser.parse('https://arxiv.org/abs/1810.04805v2?tracking=2').key,'arxiv:1810.04805v2');
const onlineACS='https://pubs.acs.org/aaemdr/article/doi/10.1021/acsaenm.6c01439/5474214/First-article';
const issueACS='https://pubs.acs.org/ascecg/article/14/49/23195/5478750/Second-article';
assert.equal(parser.parse(onlineACS).acsDOI,'10.1021/acsaenm.6c01439');
assert.equal(parser.parse(issueACS+'?tracking=1').url,issueACS);
assert.equal(parser.parse(issueACS).acsPDFPrefix,'/ascecg/article-pdf/14/49/23195/');
assert.equal(parser.parse(onlineACS).key,'acs:aaemdr:5474214');
for(const url of [onlineACS.replace('10.1021','10.1016'),issueACS.replace('/article/','/article-pdf/'),
 issueACS.replace('pubs.acs.org','pubs.acs.org.evil.invalid'),issueACS+'/extra',
 issueACS.replace('5478750','wrong')])assert.equal(parser.parse(url),null);
const c={libraryID:1,key:'ABCD1234',name:'Authorized',id:7};
const extra={libraryID:1,key:'ABCD4321',name:'Second',id:8};
const third={libraryID:1,key:'ABCD4567',name:'Third',id:9};
const lib={libraryType:'user',editable:true};
let now=Date.now(),writes=[],sessions=[];
const fake={
 URL,TextEncoder,Date:class extends Date {static now(){return now;}},
 Ci:{},Cc:{'@mozilla.org/security/random-generator;1':{getService:()=>({generateRandomBytes:randomBytes})}},
 PaperLoopAgentURL:parser,PaperLoopWorkbenchAPI:{token:'private-local',
  fail(status,code,message){throw Object.assign(new Error(message),{status,code});},
  digest:s=>createHash('sha256').update(s).digest('hex')},
 PaperLoopDOIBridge:{normalizeDOI:s=>(s||'').toLowerCase()},
 Zotero:{getMainWindow:()=>({crypto:webcrypto}),Libraries:{get:()=>lib},
  Collections:{getByLibraryAndKey:(id,key)=>[c,extra,third].find(row=>row.libraryID===id&&row.key===key)},
  ItemFields:{getID:k=>['title','DOI','publicationTitle'].includes(k)?1:false},
  Server:{Connector:{SessionManager:{create:(id,method,request)=>{
   sessions.push(request);
   return {update:async target=>assert.equal(target,'C7'),saveItems:async target=>writes.push(target),
    getItemByConnectorKey:()=>({key:'PAPER001',libraryID:1,isRegularItem:()=>true,getCollections:()=>[7]})};
  }}}}}
};
vm.runInNewContext(source('paperloop-agent.js'),fake);
const a=fake.PaperLoopAgent;a.registered=true;
const origin='chrome-extension://'+'a'.repeat(32),other='chrome-extension://'+'b'.repeat(32);
const input=(url=sd)=>({action:'collect',requestID:a.random(),url});
const status=()=>a.command({action:'agent-status'});
const api=(action,jobID)=>a.command({action,jobID,requestID:a.random()});
const begin=()=>a.begin(c);
// A lightweight native DOM and clock exercise status UI and prompt choices.
class Node {
 constructor(){this.attrs={};this.events={};this.style={};this.children=[];this.isConnected=false;}
 getAttribute(k){return this.attrs[k];}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,v){this.events[k]=v;}
 removeEventListener(k,v){assert.equal(this.events[k],v);delete this.events[k];}
 append(...nodes){for(const child of nodes)this.appendChild(child);}
 appendChild(child){this.children.push(child);child.parentNode=this;child.isConnected=true;}
 remove(){this.isConnected=false;this.parentNode.children=this.parentNode.children.filter(c=>c!==this);}
 insertBefore(child,anchor){assert.equal(anchor,pane);this.appendChild(child);}
}
const popup=new Node(),wrap=new Node(),pane=new Node(),timers=new Set();wrap.appendChild(pane);
const win={document:{getElementById:id=>({'menu_ToolsPopup':popup,'zotero-items-pane':pane})[id],
 createXULElement:()=>new Node(),createElementNS:()=>new Node()},ZoteroPane:{getSelectedCollection:()=>c},
 setInterval(tick){timers.add(tick);return tick;},clearInterval(tick){assert(timers.delete(tick));}};
let confirm=1,accepted=true,promptCode='',mark=false,option=null;
fake.Services={prompt:{
 BUTTON_POS_0:1,BUTTON_POS_1:256,BUTTON_POS_2:65536,BUTTON_TITLE_IS_STRING:127,BUTTON_POS_1_DEFAULT:1<<24,
 prompt(window,title,message,field,action,checked){
  assert.equal(window,win);assert.match(message,/使用配对码.*连接/);assert.equal(checked.value,false);
  assert.match(message,/授权分类|默认/);option=action;checked.value=mark;promptCode=field.value;return accepted;
 },
 confirmEx(window,title,message,flags,close,back,action){
  assert.equal(window,win);assert.match(message,/已开启/);assert.match(message,/Authorized/);
  assert.equal(back,'返回');option=action;assert.equal(!!(flags&this.BUTTON_POS_2*this.BUTTON_TITLE_IS_STRING),!!action);
  assert.equal(close,'关闭授权');assert(flags&this.BUTTON_POS_1_DEFAULT);return confirm;
 }
}};
const label=()=>popup.children[0].getAttribute('label');
const bar=()=>a.menus.get(win).button;
const click=()=>bar().events.click();
const tick=()=>{for(const fn of timers)fn();};
(async()=>{
 a.attach(win);a.attach(win);
 assert.equal(popup.children.length,1);assert.match(label(),/未开启/);assert.equal(timers.size,0);assert(!bar());
 assert.equal(status().enabled,false);assert.equal(status().phase,'disabled');assert.equal(status().pairingExpiresAt,null);
 assert.throws(()=>a.command(input()),{code:'PAIRING_REQUIRED'});
 lib.editable=false;assert.throws(begin,{code:'TARGET_UNAVAILABLE'});lib.editable=true;
 let s=begin();
 assert(!JSON.stringify(status()).includes(s.code));
 assert.equal(status().phase,'pairing');assert.equal(status().pairingExpiresAt,new Date(s.codeUntil).toISOString());
 assert.equal(timers.size,1);assert.match(label(),/等待配对 · 剩余 5:00/);
 assert(!label().includes(s.code));assert(!bar().title.includes(s.code));
 const savedCode=s.code,deadline=s.codeUntil;
 now+=61000;tick();assert.match(label(),/3:59/);
 win.ZoteroPane.getSelectedCollection=()=>null;
 click();assert.equal(promptCode,savedCode);assert.equal(a.session,s);assert.equal(s.codeUntil,deadline);
 now+=239001;tick();assert.equal(status().enabled,false);assert.equal(status().phase,'expired');
 assert.match(label(),/已过期/);assert.equal(timers.size,0);assert(!bar());
 win.ZoteroPane.getSelectedCollection=()=>c;accepted=false;popup.children[0].events.command();accepted=true;
 assert.equal(status().phase,'disconnected');assert(!bar());assert.equal(timers.size,0);
 let selected=[c,extra];
 win.ZoteroPane.getSelectedCollection=()=>{throw Error('singular Zotero 10 getter called for a multi-selection');};
 win.ZoteroPane.getSelectedCollections=()=>selected;
 a.configure(win);
 assert.equal(status().collectionKey,c.key);assert.equal(status().collections.length,2);
 assert.match(label(),/2 个分类 · 默认「Authorized」/);const pendingCode=promptCode;
 selected=[third];click();assert.equal(option,'添加当前分类');assert.equal(status().collections.length,2);
 mark=true;click();assert.equal(status().collections.length,3);assert.equal(status().collectionKey,c.key);
 click();assert.equal(option,'设为默认分类');assert.equal(status().collectionKey,third.key);
 assert.equal(promptCode,pendingCode);mark=false;selected=[c];
 s=begin();
 for(let i=0;i<5;i++)await assert.rejects(a.browser(origin,{action:'pair',code:'not-valid'}),{code:'BAD_CODE'});
 assert.equal(status().enabled,false);
 const keys=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const pub=await webcrypto.subtle.exportKey('jwk',keys.publicKey);
 const connect=async()=>{s=begin();await a.browser(origin,{action:'pair',code:s.code,publicKey:pub});};
 const sign=async body=>{
  const payload=JSON.stringify({at:now,nonce:a.random(),...body});
  return {payload,signature:Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(payload))).toString('hex')};
 };
 const rpc=async body=>a.browser(origin,await sign(body));
 await connect();
 assert.equal(status().paired,true);assert.equal(status().phase,'ready');assert.equal(status().pairingExpiresAt,null);
 assert.match(label(),/已开启 · 等待任务 · Authorized · 本次 Zotero 使用期间/);assert.equal(bar().children[1].textContent,'管理授权');
 click();assert.equal(a.session,s);
 now+=90001;tick();assert.equal(status().phase,'offline');assert.match(label(),/等待浏览器连接/);
 const rec=await sign({action:'claim'});
 await assert.rejects(a.browser(other,rec),{code:'PAIRING_REQUIRED'});
 await assert.rejects(a.browser(origin,{...rec,payload:rec.payload+' '}),{code:'INVALID_SIGNATURE'});
 assert.equal((await a.browser(origin,rec)).waiting,null);assert.equal(status().phase,'ready');
 await assert.rejects(a.browser(origin,rec),{code:'STALE_MESSAGE'});
 await assert.rejects(rpc({action:'claim',at:now-30001}),{code:'STALE_MESSAGE'});
 assert.throws(()=>a.command({...input(),targetID:'C12'}),{code:'INVALID_FIELDS'});
 assert.throws(()=>a.command({...input(),cookie:'never'}),{code:'INVALID_FIELDS'});
 const req=input(),first=a.command(req);
 assert.equal(a.command(req).replayed,true);
 assert.equal(a.command(input()).jobID,first.jobID);
 assert.throws(()=>a.command({...req,url:cn}),{code:'REQUEST_ID_REUSED'});
 const claim=async()=>(await rpc({action:'claim'})).job;
 const work=await claim();
 assert.equal(work.id,first.jobID);assert.equal(status().phase,'running');assert.match(label(),/正在收藏/);
 await rpc({action:'report',jobID:first.jobID,lease:work.lease,state:'login_required',reason:'LOGIN_REQUIRED'});
 assert.equal(status().phase,'login_required');assert.equal((await rpc({action:'claim'})).waiting,'login_required');
 assert.match(label(),/等待网站登录/);
 const queued=a.command(input(sd.replace('0339','0338')));
 assert.equal(queued.blockedBy,first.jobID);assert.equal(await claim(),null);
 const second=a.command(input(cn));const different=await claim();assert.equal(different.id,second.jobID);
 assert.equal(status().phase,'running');assert.equal(status().waiting,'login_required');
 await rpc({action:'report',jobID:second.jobID,lease:different.lease,state:'verification_required',reason:'VERIFICATION_REQUIRED'});
 api('collection-resume',first.jobID);
 assert.equal(status().phase,'verification_required');assert.match(label(),/等待网站验证/);
 assert.equal(a.info(s).waiting,'verification_required');
 api('collection-cancel',second.jobID);
 await assert.rejects(rpc({action:'authorize',jobID:second.jobID,lease:different.lease}),{code:'STALE_JOB'});
 const resumed=await claim();assert.equal(resumed.id,first.jobID);
 const auth=await rpc({action:'authorize',jobID:resumed.id,lease:resumed.lease});
 assert.equal(auth.createTicket.length,32);
 const reqData={createTicket:auth.createTicket,uri:sd,sessionID:'a'.repeat(24),items:[
  {id:'one',title:'Paper',itemType:'journalArticle',notes:[{note:'unexpected'}],attachments:[{url:'https://example.org/'}],
   collections:['OTHER'],url:'file:///untrusted',publicationTitle:'Journal name'}]};
 const create=(data=reqData,from=origin)=>a.create({headers:{origin:from},data});
 await assert.rejects(create(reqData,other),{code:'INVALID_TICKET'});
 await assert.rejects(create({...reqData,uri:cn}),{code:'INVALID_METADATA'});
 await assert.rejects(create({...reqData,items:reqData.items.concat(reqData.items)}),{code:'INVALID_METADATA'});
 c.deleted=true;await assert.rejects(create(),{code:'TARGET_UNAVAILABLE'});c.deleted=false;
 assert.equal(writes.length,0);
 const [p,q]=await Promise.allSettled([create(),create()]);
 assert.equal(p.status,'fulfilled');assert.equal(q.reason.code,'INVALID_TICKET');
 assert.deepEqual(writes,['C7']);
 const row=sessions[0].data.items[0];
 assert.equal(row.publicationTitle,'Journal name');assert.equal(row.url,sd);
 assert(!row.collections&&!row.attachments.length&&!row.notes.length);
 assert(!JSON.stringify(sessions).includes(auth.createTicket));
 assert.throws(()=>api('collection-cancel',first.jobID),{code:'WRITE_STARTED'});
 now+=300001;
 const read=id=>api('collection-job',id);
 assert.equal(read(first.jobID).state,'uncertain');
 assert.throws(()=>api('collection-resume',first.jobID),{code:'NOT_RESUMABLE'});
 assert.equal((await claim()).id,queued.jobID);
 now+=300001;assert.equal(read(queued.jobID).state,'failed');
 assert(!JSON.stringify(read(queued.jobID)).includes(sd));
 now+=5*3600000;assert.equal(status().enabled,true);assert.equal(status().phase,'offline');a.revoke();
 await assert.rejects(rpc({action:'claim'}),{code:'PAIRING_REQUIRED'});
 assert.equal(status().phase,'disconnected');assert.equal(timers.size,0);assert(!bar());
 await connect();
 const finish=(job,state,fields={})=>rpc({action:'report',jobID:job.id,lease:job.lease,state,...fields});
 const stale=a.command(input(sd.replace('0339','0345')));
 const afterRetry=await finish(await claim(),'unrecognized',{reason:'NO_TRANSLATOR',retried:true});
 assert.equal(read(stale.jobID).retried,true);
 assert.equal(afterRetry.recent[0].retried,true);
 assert.equal(await claim(),null);
 assert.equal(api('collection-resume',stale.jobID).retried,false);
 api('collection-cancel',stale.jobID);
 const denied=a.command(input());
 assert.equal((await finish(await claim(),'access_denied',{reason:'ACCESS_DENIED'})).waiting,'access_denied');
 assert.equal(status().phase,'access_denied');assert.match(label(),/网站拒绝访问/);
 assert.match(bar().title,/打开论文页.*网络和访问权限.*继续原任务/);
 assert.equal((await rpc({action:'claim'})).waiting,'access_denied');
 const next=a.command(input(sd.replace('0339','0340')));
 assert.equal(next.blockedBy,undefined);
 const afterDenial=await claim();assert.equal(afterDenial.id,next.jobID);
 assert.equal(status().phase,'running');assert.equal(status().waiting,null);
 fake.Zotero.Items={getByLibraryAndKeyAsync:async()=>({key:'ITEM0001',libraryID:1,isRegularItem:()=>true,getCollections:()=>[7]})};
 fake.PaperLoopDOIBridge.findUsablePDF=async()=>({getFilePathAsync:async()=>'test.pdf'});
 fake.IOUtils={read:async()=>Buffer.from('%PDF-')};
 fake.PaperLoopDOIBridge.findUsableSnapshot=async()=>null;
 await rpc({action:'authorize',jobID:afterDenial.id,lease:afterDenial.lease});
 assert.equal((await finish(afterDenial,'saved',{itemKey:'ITEM0001'})).waiting,null);
 assert.equal(status().phase,'ready');assert.equal(read(next.jobID).state,'saved');
 const login=a.command(input(cn));
 await finish(await claim(),'login_required');
 api('collection-resume',denied.jobID);
 const retryDenied=await claim();assert.equal(retryDenied.id,denied.jobID);
 assert.equal((await finish(retryDenied,'access_denied')).waiting,'login_required');
 assert.equal(status().phase,'login_required');
 api('collection-cancel',login.jobID);assert.equal(status().phase,'access_denied');
 api('collection-resume',denied.jobID);assert.equal(status().waiting,null);
 await finish(await claim(),'access_denied');api('collection-cancel',denied.jobID);
 assert.equal(status().phase,'ready');assert.equal((await rpc({action:'claim'})).waiting,null);
 await connect();await rpc({action:'disconnect'});assert.equal(status().phase,'disconnected');
 assert.match(label(),/已关闭/);assert(!bar());
 await connect();
 const original=s.publicKey;
 selected=[extra];confirm=1;click();assert.equal(option,'添加当前分类');assert.equal(status().collections.length,1);
 confirm=2;click();assert.equal(status().collections.length,2);assert.equal(status().collectionKey,c.key);
 click();assert.equal(option,'设为默认分类');assert.equal(status().collectionKey,extra.key);assert.equal(s.publicKey,original);
 selected=[{...third,libraryID:2}];click();assert.equal(option,null);assert.equal(status().collections.length,2);
 selected=[c,third];click();assert.equal(status().collections.length,3);assert.equal(status().collectionKey,extra.key);
 confirm=0;click();assert.equal(status().enabled,false);assert.equal(timers.size,0);
 // A newly discovered browser must explicitly be chosen by the Zotero user.
 const prefs=new Map();fake.Zotero.Prefs={get:k=>prefs.get(k),set:(k,v)=>prefs.set(k,v),clear:k=>prefs.delete(k)};
 const announcement=async()=>({action:'discover',publicKey:pub,...await sign({action:'discover',browser:'Edge'})});
 const ad=await announcement();
 await assert.rejects(a.browser('https://example.org',ad),{code:'EXTENSION_REQUIRED'});
 await assert.rejects(a.browser(origin,{...ad,payload:ad.payload+' '}),{code:'INVALID_SIGNATURE'});
 assert.equal((await a.browser(origin,ad)).approved,false);
 await assert.rejects(a.browser(origin,ad),{code:'STALE_MESSAGE'});
 assert(!status().paired);
 const id=a.availableBrowsers()[0].id;
 now+=76000;assert.throws(()=>a.connect(id,[c],'remember'),{code:'STALE_BROWSER'});
 await a.browser(origin,await announcement());
 s=a.connect(id,[c,extra],'remember');
 const hello=await a.browser(origin,await announcement());
 assert.equal(hello.approved,true);assert(hello.channel);assert(!hello.collections);
 assert.equal((await a.browser(other,await announcement())).approved,false);
 const call=body=>rpc({...body,channel:s.channel});
 await assert.rejects(rpc({action:'claim'}),{code:'STALE_SESSION'});
 const settings=fields=>call({action:'control',revision:s.revision,...fields});
 await assert.rejects(settings({op:'enable',key:third.key,value:true}),{code:'TARGET_NOT_AUTHORIZED'});
 const one=a.command(input()),two=a.command({...input(cn),collectionKey:extra.key});
 const workOne=(await call({action:'claim'})).job;
 assert.equal(workOne.id,one.jobID);
 await settings({op:'enable',key:c.key,value:false});
 assert.equal(read(one.jobID).state,'cancelled');assert.equal(read(two.jobID).state,'queued');
 assert.equal(status().collectionKey,extra.key);assert.equal(status().paired,true);
 await assert.rejects(call({action:'authorize',jobID:one.jobID,lease:workOne.lease}),{code:'STALE_JOB'});
 assert.throws(()=>a.command({...input(),collectionKey:c.key}),{code:'COLLECTION_DISABLED'});
 await settings({op:'pause',value:true});assert.equal((await call({action:'claim'})).job,null);
 assert.throws(()=>a.command(input()),{code:'AGENT_PAUSED'});
 await settings({op:'pause',value:false});
 const workTwo=(await call({action:'claim'})).job;assert.equal(workTwo.id,two.jobID);
 await call({action:'authorize',jobID:two.jobID,lease:workTwo.lease});
 await settings({op:'enable',key:extra.key,value:false});
 assert.equal(read(two.jobID).state,'uncertain');
 assert(status().paired&&!status().enabled);assert.equal(status().collectionKey,'');
 await settings({op:'enable',key:c.key,value:true});assert.equal(status().collectionKey,c.key);
 assert(!prefs.get(a.trustPref).includes(s.channel));assert(!prefs.get(a.trustPref).includes(c.name));
 const oldChannel=s.channel,replay=await sign({action:'claim',channel:oldChannel});
 a.session=null;await a.restore();s=a.session;
 assert.notEqual(s.channel,oldChannel);assert(status().paired);assert.equal(s.jobs.size,0);
 assert.equal(s.grants.get(extra.key).enabled,false);
 await assert.rejects(a.browser(origin,replay),{code:'STALE_SESSION'});
 assert.equal((await a.browser(origin,await announcement())).channel,s.channel);
 a.setMode(s,'session');assert(!prefs.get(a.trustPref));
 a.setMode(s,'remember');await call({action:'disconnect'});assert(!prefs.get(a.trustPref));
 await a.restore();assert(!a.session);
 console.log('Signed browser discovery, explicit approval, session restore, pause, per-collection off/on and stale tickets passed');
 begin();const oldButton=bar();a.detach(win);
 assert(!oldButton.isConnected);assert(!oldButton.events.click);assert(!popup.events.popupshowing);assert.equal(timers.size,0);
 assert(!a.menus.size);assert(!popup.children.length);
 console.log('Agent menu, countdown, status bar, multi-selection, defaults, login/verification and nonblocking access denial, disconnect and teardown checks passed');
 console.log('Agent publisher URL, session, replay, site pause, scoped creation and timeout checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
