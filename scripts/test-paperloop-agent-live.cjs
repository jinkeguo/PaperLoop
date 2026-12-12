'use strict';
// Explicit opt-in only. Use the unchanged packaged extensions against real public sites.
// No mock network, modified certificates, personal profiles, cookies or login automation.
const fs = require('node:fs');
const path = require('node:path');
const {execFile}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');
const repo=path.resolve(__dirname,'..');
const root=fs.realpathSync(process.argv[2]);
const profile=fs.realpathSync(path.join(root,'profile'));
if(!/^paperloop-native-test-[a-f0-9-]+$/.test(path.basename(root)) ||
   path.dirname(root)!==fs.realpathSync(path.join(repo,'paperloop-release')) ||
   profile!==path.join(root,'profile') || !fs.existsSync(path.join(profile,'user.js')) ||
   !fs.existsSync(path.join(root,'data')) || fs.existsSync(path.join(root,'agent-e2e.json')))
    throw Error('A fresh isolated test root is required');
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8').replace(/^\uFEFF/,''));
const ready=read('agent-ready.json'),config=read('profile/paperloop-cli.json');
const report={ok:false,tests:[],documents:[],articles:[]};
let context,stage='verify isolated host';
function check(ok,name){if(!ok)throw Error(name);report.tests.push(name);}
function publish(){fs.writeFileSync(path.join(root,'live-results.json'),JSON.stringify(report,null,2));}
async function cli(command,...args){
 const data=await new Promise(resolve=>execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
  '-File',path.join(repo,'cli','paperloop-agent.ps1'),command,'-ProfilePath',profile,...args],
  {windowsHide:true,timeout:125000,encoding:'utf8'},(error,output)=>resolve({error,output})));
 const json=JSON.parse(data.output.replace(/^\uFEFF/,''));
 if(!json.ok || (data.error && data.error.code!==2))throw Error('Unexpected CLI result');
 return json;
}
const papers=[
 {site:'sciencedirect',url:'https://www.sciencedirect.com/science/article/pii/S0142941822003920',
  doi:'10.1016/j.polymertesting.2022.107871',match:'in situ monitoring of epoxy resin curing process'},
 {site:'cnki',url:'https://kns.cnki.net/kcms/detail/detail.aspx?filename=HKXB20241029003&dbname=CJFD&dbcode=CJFQ',
  match:'低空空域规划研究现状与展望'}
];
async function main(){
 check(fs.realpathSync(ready.profilePath)===profile&&Number.isInteger(ready.port)&&ready.port>1024&&ready.port<65536&&ready.port!==23119&&
       config.host==='127.0.0.1'&&config.port===ready.port&&config.path==='/paperloop/cli/v1'&&
       /^[A-F0-9]{8}$/.test(ready.code),'Test CLI, browser and native host use an isolated port and profile');
 const base='http://127.0.0.1:'+ready.port+'/';
 async function native(endpoint,body,withKey=false){
  const response=await fetch(base+endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{'Content-Type':'application/json','Zotero-Allowed-Request':'1',...(withKey?{'X-PaperLoop-CLI-Token':config.token}:{})},
   body:JSON.stringify(body)});
  if(!response.ok)throw Error('Native endpoint rejected request');
  return response.json();
 }
 const list=async collectionKey=>(await native('paperloop/cli/v1',{action:'list',libraryID:ready.libraryID,collectionKey},true)).rows;
 const state=itemKey=>native('connector/paperloop/state',{libraryID:ready.libraryID,itemKey});
 check(!(await list(ready.collectionKey)).length&&!(await list(ready.secondKey)).length,'Both isolated test collections are empty');
 stage='start clean Edge';
 let chromium;
 try{({chromium}=require('playwright'));}catch(_){
  ({chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')));
 }
 const extension=path.join(root,'browser-extension');
 // Keep the generated Chromium IndexedDB path below the Windows path limit.
 const browserProfile=fs.mkdtempSync(path.join(root,'e-'));
 context=await chromium.launchPersistentContext(browserProfile,{
  executablePath:process.env.PAPERLOOP_EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless:true,ignoreDefaultArgs:['--disable-extensions'],timeout:25000,
  args:['--headless=new','--disable-background-networking','--disable-extensions-except='+extension,'--load-extension='+extension]
 });
 context.setDefaultTimeout(15000);
 await context.route(/^https?:\/\/(?:localhost|127\.[\d.]+|\[::1\])[:/]/i,route=>
   route.request().url().startsWith(base)?route.continue():route.abort('blockedbyclient'));
 const record=(req,status)=>{
  if(!req.isNavigationRequest()||req.resourceType()!=='document')return;
  try{if(req.frame().parentFrame())return;}catch(_){} // New tabs may not have a Playwright frame yet.
  const url=new URL(req.url());
  if(url.protocol!=='https:'||report.documents.length>30)return;
  report.documents.push({host:url.hostname,status});
 };
 context.on('response',r=>record(r.request(),r.status()));
 context.on('requestfailed',r=>record(r,(r.failure()?.errorText||'failed').split(' ')[0].slice(0,60)));
 stage='load bundled translators';
 const isWorker=w=>w.url().endsWith('/background-worker.js');
 const worker=context.serviceWorkers().find(isWorker)||await context.waitForEvent('serviceworker',{predicate:isWorker});
 report.catalog=await worker.evaluate(async url=>{
  await Zotero.initDeferred.promise;
  await Zotero.Prefs.set('connector.url',url);
  await Zotero.Connector.ping({});
  const metadata=await Zotero.Connector.callMethod('getTranslators',{});
  await Zotero.Translators.loadNewMetadata(metadata,true,false);
  return {connected:Zotero.Prefs.get('connector.url')===url,translators:metadata.map(t=>t.label)
   .filter(t=>/cnki|知网|science\s*direct|^embedded metadata$/i.test(t))};
 },base);
 check(report.catalog.connected,'Extension uses the isolated connector');
 await worker.evaluate(()=>{
  globalThis.testMessages=[];
  chrome.runtime.onMessage.addListener((m,s)=>{
   if(m?.type==='paperloop-agent-settings')testMessages.push({id:s.id===chrome.runtime.id,
    options:s.url?.split('#')[0]===chrome.runtime.getURL('preferences/preferences.html'),frame:s.frameId,command:m.command});
  });
 });
 stage='pair both test folders';
 const expected=new URL('preferences/preferences.html#paperloop-agent',worker.url()).href;
 const opened=context.waitForEvent('page',{predicate:p=>p.url()===expected||p.url().startsWith(expected.split('#')[0])});
 await worker.evaluate(async()=>{await globalThis.PaperLoopAgentUI.openOptions();});
 const prefs=await opened;
 stage='open settings';
 await prefs.waitForURL(expected,{waitUntil:'domcontentloaded'});
 stage='await visible off state';
 await delay(1200);
 await prefs.screenshot({path:path.join(root,'options-before-pair.png'),timeout:5000});
 report.form={status:(await prefs.locator('#paperloop-agent-status').textContent()).slice(0,80),
   visible:await prefs.locator('#paperloop-agent-code').isVisible()};
 if(!report.form.visible){
  report.diagnostic=await prefs.evaluate(async()=>{
   const msg={type:'paperloop-agent-settings',command:'status'};
   const output={};
   for(const runtime of ['browser','chrome'])try{
    const reply=await globalThis[runtime].runtime.sendMessage(msg);
    output[runtime]={ok:reply?.ok,error:reply?.error,kind:typeof reply,keys:Object.keys(reply||{}).slice(0,12)};
   }catch(e){output[runtime]={e:e.message.slice(0,120)};}
   return output;
  });
  report.listeners=await worker.evaluate(()=>({messages:testMessages,badge:PaperLoopAgentUI.badge().text}));
 }
 publish();
 await prefs.locator('#paperloop-agent-status').filter({hasText:'未开启'}).waitFor({state:'visible'});
 stage='fill test pairing form';
 await prefs.locator('#paperloop-agent-code').fill(ready.code);
 stage='click to pair';
 await prefs.locator('#paperloop-agent-connect').click();
 stage='confirm pairing';
 try{await prefs.locator('#paperloop-agent-disconnect').waitFor({state:'visible'});}
 catch(e){report.feedback=(await prefs.locator('#paperloop-agent-feedback').innerText()).slice(0,100);throw e;}
 const paired=await cli('status');
 check(paired.connected&&paired.paired&&paired.phase==='ready'&&paired.collections.length===2&&
   paired.collectionKey===ready.collectionKey&&paired.collections.some(c=>c.collectionKey===ready.secondKey),'One pairing covers both folders');
 publish();
 for(const paper of papers){
  const first=paper.site==='cnki'?ready.secondKey:ready.collectionKey;
  const second=first===ready.secondKey?ready.collectionKey:ready.secondKey;
  const args=['-Url',paper.url,...(paper.doi?['-Doi',paper.doi]:[])];
  stage='collect '+paper.site;
  // Also exercise reuse of an already open real paper. Never follow challenges manually.
  if(paper.site==='sciencedirect'){
  const articlePage=await context.newPage();
  let http;
  try{http=(await articlePage.goto(paper.url,{waitUntil:'domcontentloaded',timeout:26000}))?.status();}
  catch(_){http='unavailable';}
  await delay(1800);
  const probe=await articlePage.evaluate(()=>({
    host:location.hostname,title:document.title.slice(0,110),
    hasArticle:!!document.querySelector('meta[name=citation_title],article .abstract, .wx-tit h1'),
    gate:!!document.querySelector('iframe[src*="captcha"],iframe[src*="challenges.cloudflare"],#challenge-form,[id*="captcha"],[class*="captcha"]'),
    publisherRefusal:/There was a problem providing the content you requested/i.test((document.body?.innerText||'').slice(0,160))
  })).catch(()=>({host:'navigation'}));
  report.documents.push({http,...probe});publish();
  }
  const pre=await list(first),pre2=await list(second);
  const result=await cli(paper.site==='sciencedirect'?'save-page':'collect',...args,'-CollectionKey',first,'-WaitSeconds','95');
  const r={site:paper.site,url:paper.url,state:result.state,reason:result.reason,
   hasPDF:result.hasPDF,hasSnapshot:result.hasSnapshot,confirmed:false};
  report.articles.push(r);publish();
  if(paper.site==='sciencedirect'&&report.documents.some(p=>p.publisherRefusal)) {
   check(result.state==='access_denied'&&!result.itemKey,'ScienceDirect refusal is not reported as a Translator failure');
   await prefs.bringToFront();
   await prefs.locator('#paperloop-agent-status').filter({hasText:'网站拒绝访问'}).waitFor({state:'visible'});
   check((await cli('status')).phase==='access_denied','Browser and Zotero expose the publisher refusal');
  }
  const rows=await list(first);
  check(result.collectionKey===first&&(await list(second)).length===pre2.length,paper.site+' respected the requested destination');
  if(!result.itemKey){
   check(rows.length===pre.length&&!result.hasPDF&&!result.hasSnapshot&&!['saved','metadata_only'].includes(result.state),
    paper.site+' did not save a gate, error page or an unverified citation');
   continue;
  }
  const row=rows.find(x=>x.itemKey===result.itemKey),s=await state(result.itemKey);
  r.title=row?.title;r.doi=s.doi;publish();
  check(rows.length===pre.length+1&&row?.title?.replace(/<[^>]+>/g,'').toLowerCase().includes(paper.match)&&
   (!paper.doi||s.doi?.toLowerCase()===paper.doi)&&s.status==='existing'&&s.itemKey===result.itemKey,
   paper.site+' title, identity and native collection membership verified');
  check(!!s.hasPDF===!!result.hasPDF&&!!s.hasSnapshot===!!result.hasSnapshot&&
   (!s.hasSnapshot||!!s.snapshotAttachmentKey)&&(result.state!=='saved'||!!s.hasPDF),paper.site+' attachment reports agree');
  if(s.hasPDF){
   const files=path.join(root,'data','storage',s.pdfAttachmentKey);
   const pdf=fs.readdirSync(files).find(n=>/\.pdf$/i.test(n));
   const bytes=fs.readFileSync(path.join(files,pdf));
   check(bytes.length>1024&&bytes.subarray(0,5).toString()==='%PDF-'&&bytes.subarray(-2048).includes('%%EOF'),paper.site+' readable PDF header and trailer');
   r.pdfBytes=bytes.length;
  }
  r.confirmed=true;publish();
  if(!['saved','metadata_only'].includes(result.state))continue;
  stage='second destination '+paper.site;
  const also=await cli('collect',...args,'-CollectionKey',second,'-WaitSeconds','70');
  r.secondState=also.state;
  const again=await state(result.itemKey),rows2=await list(second);
  r.shared=also.itemKey===result.itemKey&&also.collectionKey===second&&rows2.length===pre2.length+1&&
   rows2.some(x=>x.itemKey===result.itemKey)&&(await list(first)).length===rows.length&&
   (!s.hasPDF||s.pdfAttachmentKey===again.pdfAttachmentKey)&&s.noteKey===again.noteKey;
  publish();check(r.shared,paper.site+' one item and note shared between both destinations');
 }
 stage='shutdown';
 await prefs.bringToFront();await prefs.locator('#paperloop-agent-disconnect').click();
 await prefs.locator('#paperloop-agent-code').waitFor({state:'visible'});
 check(!(await cli('status')).enabled,'End of live run revokes the isolated grant');
 report.confirmed=report.articles.filter(r=>r.confirmed).length;
 report.pdfs=report.articles.filter(r=>r.confirmed&&r.pdfBytes).length;
 report.ok=true; // Completion of the probe only. Collection results belong to articles[].
}
main().catch(e=>{report.error=stage+' ('+e.name+')';process.exitCode=1;}).finally(async()=>{
 try{await context?.close();}catch(_){}
 publish();
 const file=path.join(root,'agent-e2e.json');
 fs.writeFileSync(file+'.tmp',JSON.stringify(report,null,2));
 fs.renameSync(file+'.tmp',file);
 console.log(JSON.stringify({error:report.error,catalog:report.catalog,documents:report.documents,articles:report.articles}));
});
