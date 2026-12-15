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
const ready=read(fs.existsSync(path.join(root,'agent-ready.json'))?'agent-ready.json':'reconnect-ready.json'),config=read('profile/paperloop-cli.json');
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
  match:'低空空域规划研究现状与展望'},
 {site:'arxiv',url:'https://arxiv.org/abs/1810.04805',match:'bert: pre-training'},
 {site:'arxiv',url:'https://arxiv.org/abs/1706.03762',match:'attention is all you need'}
];
async function main(){
 check(fs.realpathSync(ready.profilePath)===profile&&Number.isInteger(ready.port)&&ready.port>1024&&ready.port<65536&&ready.port!==23119&&
       config.host==='127.0.0.1'&&config.port===ready.port&&config.path==='/paperloop/cli/v1'&&
       ready.discovery===true&&!ready.code,'Test CLI, browser and native host use an isolated port and profile');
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
 const browserProfile=ready.restart?path.join(root,'r'):fs.mkdtempSync(path.join(root,'e-'));
 context=await chromium.launchPersistentContext(browserProfile,{
  executablePath:process.env.PAPERLOOP_EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  viewport:{width:1440,height:960},deviceScaleFactor:2,headless:true,ignoreDefaultArgs:['--disable-extensions'],timeout:25000,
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
   .filter(t=>/cnki|知网|science\s*direct|arxiv|^embedded metadata$/i.test(t))};
 },base);
 check(report.catalog.connected,'Extension uses the isolated connector');
 if(ready.restart)return restartCheck(worker,native);
 stage='authorize browser in Zotero menu';
 let paired;
 for(let attempt=0;attempt<63;attempt++){
  paired=await native('paperloop/cli/v1',{action:'agent-status'},true);
  if(paired?.connected&&paired.paired&&paired.collections.length===2)break;
  await delay(600);
 }
 check(paired.connected&&paired.paired&&paired.phase==='ready'&&paired.mode==='remember'&&
   paired.collectionKey===ready.collectionKey&&paired.collections.some(c=>c.collectionKey===ready.secondKey),
   'One Zotero menu action connects Edge without a code or an options page');
 check(!context.pages().some(p=>p.url().startsWith('chrome-extension://')),'No extension options page opened');
 let lastPage;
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
  if(paper.site==='arxiv'&&paper.url.endsWith('1706.03762')){
   lastPage=await context.newPage();
   await lastPage.goto(paper.url,{waitUntil:'domcontentloaded',timeout:30000});
   await lastPage.bringToFront();
  }
  const pre=await list(first),pre2=await list(second);
  const result=await cli(paper.site==='sciencedirect'?'save-page':'collect',...args,'-CollectionKey',first,'-WaitSeconds','95');
  const r={site:paper.site,url:paper.url,state:result.state,reason:result.reason,
   hasPDF:result.hasPDF,hasSnapshot:result.hasSnapshot,confirmed:false};
  report.articles.push(r);publish();
  if(paper.site==='sciencedirect'&&report.documents.some(p=>p.publisherRefusal)) {
   check(result.state==='access_denied'&&!result.itemKey,'ScienceDirect refusal is not reported as a Translator failure');
   check((await worker.evaluate(()=>PaperLoopAgentUI.badge().text))==='?','Publisher refusal visible on the extension');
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
  if(paper.site==='arxiv'||!['saved','metadata_only'].includes(result.state))continue;
  stage='second destination '+paper.site;
  const also=await cli('collect',...args,'-CollectionKey',second,'-WaitSeconds','70');
  r.secondState=also.state;
  const again=await state(result.itemKey),rows2=await list(second);
  r.shared=also.itemKey===result.itemKey&&also.collectionKey===second&&rows2.length===pre2.length+1&&
   rows2.some(x=>x.itemKey===result.itemKey)&&(await list(first)).length===rows.length&&
   (!s.hasPDF||s.pdfAttachmentKey===again.pdfAttachmentKey)&&s.noteKey===again.noteKey;
  publish();check(r.shared,paper.site+' one item and note shared between both destinations');
 }
 stage='capture browser menu';
 if(lastPage&&report.articles.filter(r=>r.pdfBytes&&r.site==='arxiv').length>=2){
  await lastPage.bringToFront();
  await worker.evaluate(async url=>{
   const target=(await chrome.tabs.query({})).find(t=>t.url===url);
   await chrome.tabs.sendMessage(target.id,{type:'paperloop-agent-open'},{frameId:0});
  },lastPage.url());
  const host=lastPage.locator('[data-paperloop-sidebar-host]');
  await host.waitFor({state:'visible'});await delay(1650);
  const bounds=await host.boundingBox();
  check(bounds.width>320&&bounds.height>500,'PaperLoop menu expanded on the actual arXiv article');
  await host.screenshot({path:path.join(root,'agent-browser.png'),timeout:10000});
  // Capture only the public title and authors with the extension header.
  const authors=await lastPage.locator('div.authors').first().boundingBox({timeout:5000});
  if(authors&&authors.y+authors.height<260){
   const height=Math.ceil(authors.y+authors.height+12);
   await lastPage.screenshot({path:path.join(root,'agent-article.png'),clip:{x:0,y:0,width:1440,height},timeout:10000});
  }
 }
 report.confirmed=report.articles.filter(r=>r.confirmed).length;
 report.pdfs=report.articles.filter(r=>r.confirmed&&r.pdfBytes).length;
 report.ok=true; // Completion of the probe only. Collection results belong to articles[].
}
async function restartCheck(worker,native){
 // Use an empty local test document, never a real account or publisher.
 const url='https://example.org/paperloop-reconnection-test';
 await context.route(url,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><title>Reading</title><body></body></html>'}));
 const page=await context.newPage();
 await page.goto(url,{waitUntil:'load'});await page.bringToFront();
 const status=()=>native('paperloop/cli/v1',{action:'agent-status'},true);
 const wait=async predicate=>{
  for(let i=0;i<135;i++){
   const s=await status();if(predicate(s))return s;
   await delay(300);
  }
  throw new Error('Timed out waiting for '+stage);
 };
 stage='restore browser session';
 const s=await wait(state=>state.connected&&state.paired&&state.collections.length===2);
 check(s.mode==='remember'&&s.collectionKey===ready.collectionKey,'Same browser and authorized collections connected');
 check(!context.pages().some(p=>p.url().startsWith('chrome-extension://')),'No options or confirmation page');
 stage='show actual sidebar';
 await worker.evaluate(async url=>{
  const tab=(await chrome.tabs.query({})).find(t=>t.url===url);
  if(!await PaperLoopAgentBrowser.ensure(tab))throw Error('Sidebar unavailable');
  await chrome.tabs.sendMessage(tab.id,{type:'paperloop-agent-open'},{frameId:0});
 },url);
 await page.locator('[data-paperloop-sidebar-host]').waitFor({state:'visible'});
 const cdp=await context.newCDPSession(page);
 async function click(op,key){
  stage='click sidebar '+op;
  for(let n=0;n<35;n++){
   const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});
   function find(node){
    const attrs=node.attributes||[],attr=k=>attrs.includes(k)?attrs[attrs.indexOf(k)+1]:undefined;
    if(attr('data-op')===op&&(!key||attr('data-key')===key))return node;
    for(const c of [...(node.shadowRoots||[]),...(node.children||[])]){const selected=find(c);if(selected)return selected;}
   }
   const node=find(root);
   if(node){
    try{
     const {backendNodeId}=node;
     await cdp.send('DOM.scrollIntoViewIfNeeded',{backendNodeId});
     const {model:{border:q}}=await cdp.send('DOM.getBoxModel',{backendNodeId});
     await page.mouse.click((q[0]+q[4])/2,(q[1]+q[5])/2);await delay(350);return;
    }catch(_){}
   }
   await delay(300);
  }
  throw new Error('Button unavailable');
 }
 if(ready.restart===1){
  await click('enable',ready.secondKey);
  const off=await wait(x=>x.collections.find(c=>c.collectionKey===ready.secondKey).enabled===false);
  check(off.enabled&&off.collectionKey===ready.collectionKey,'Trusted sidebar click only disables second collection');
  await click('pause');await wait(x=>x.paused);
  check(true,'Global pause from the sidebar reaches Zotero');
 }else{
  check(s.paused&&!s.enabled&&s.collections.find(c=>c.collectionKey===ready.secondKey).enabled===false,'Restarted with correct switches and no second confirmation');
  await click('pause');await wait(x=>x.enabled&&!x.paused);
  await click('enable',ready.secondKey);await wait(x=>x.collections.every(c=>c.enabled));
  await click('default',ready.secondKey);await wait(x=>x.collectionKey===ready.secondKey);
  await click('enable',ready.secondKey);await wait(x=>x.collectionKey===ready.collectionKey);
  await click('enable',ready.collectionKey);await wait(x=>x.paired&&x.idle&&!x.enabled);
  await click('enable',ready.collectionKey);await wait(x=>x.paired&&x.enabled&&x.collectionKey===ready.collectionKey);
  check(true,'Changing the default, turning off every collection and resuming all work in place');
  await click('disconnect');await click('forget');await wait(x=>!x.paired&&!x.enabled);
  check(true,'Disconnected in the sidebar without leaving the page');
 }
 report.ok=true;
}
main().catch(e=>{report.error=stage+' ('+e.name+') '+e.message.slice(0,200);process.exitCode=1;}).finally(async()=>{
 try{await context?.close();}catch(_){}
 publish();
 const file=path.join(root,ready.restart===1?'reconnect-done.json':'agent-e2e.json');
 fs.writeFileSync(file+'.tmp',JSON.stringify(report,null,2));
 fs.renameSync(file+'.tmp',file);
 console.log(JSON.stringify({error:report.error,catalog:report.catalog,documents:report.documents,articles:report.articles}));
});
