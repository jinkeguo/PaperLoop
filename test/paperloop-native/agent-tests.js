// Called only after bootstrap has verified the disposable data and profile paths.
async function testAgentBridge(win,collection,check,root,profile,realBrowser) {
 const a=Zotero.PaperLoopAgent;
 check(a?.registered&&a.menus.has(win),'Agent authorization menu attached in native host');
 const status=()=>a.command({action:'agent-status'}),label=()=>a.menus.get(win).node.getAttribute('label');
 const bar=()=>win.document.getElementById('paperloop-agent-status');
 check(!status().enabled&&status().phase==='disabled'&&label().includes('未开启')&&!bar(),'agent visibly disabled by default');
 const ui=Zotero.PaperLoopWorkbench.controllers.get(win);
 if(realBrowser&&Zotero.Prefs.get('paperloop.test.agentLive'))return liveAgentMenu(win,collection,check,root,profile,ui,a);
 ui.updateAgent();ui.buttons.agent.click();
 check(!ui.buttons.agent.hidden&&!ui.agentInfo.hidden&&ui.buttons.configure.textContent.includes('使用配对码'),'inline Agent control explains pairing before authorization');
 const s=a.begin(collection);
 ui.updateAgent();
 check(ui.agentSlot.contains(bar())&&!ui.agentInfo.textContent.includes(s.code)&&ui.buttons.configure.textContent.includes('取消配对'),'one inline pairing action and no code in task overview');
 ui.buttons.agent.click();
 check(ui.agentInfo.hidden&&ui.buttons.agent.getAttribute('aria-expanded')==='false','Agent overview collapses without ending pairing');
 check(/^[A-F0-9]{8}$/.test(s.code)&&s.targetID==='C'+collection.id,'authorization bound to selected collection');
 check(status().phase==='pairing'&&status().pairingExpiresAt===new Date(s.codeUntil).toISOString()&&
  label().includes('等待配对')&&label().includes('剩余')&&bar()?.textContent.includes('查看配对码')&&
  !label().includes(s.code)&&!bar().textContent.includes(s.code),'native pairing countdown never exposes the code in the menu or document');
 const second=new Zotero.Collection();second.libraryID=s.libraryID;second.name='Second Agent collection';await second.saveTx();
 a.include(s,[second]);
 check(status().collections.length===2&&status().collections.find(d=>d.isDefault)?.collectionKey===collection.key&&
  status().collections.some(d=>d.collectionKey===second.key)&&status().collectionKey===collection.key&&
  bar()?.textContent.includes('2 个分类')&&label().includes('默认'),'second native collection is authorized without replacing the default');
 if(realBrowser){
  const ready=root.clone(),done=root.clone();
  ready.append('agent-ready.json');done.append('agent-e2e.json');
  await IOUtils.writeJSON(ready.path,{port:Zotero.Prefs.get('httpServer.port'),code:s.code,profilePath:profile.path,libraryID:s.libraryID,collectionKey:s.collectionKey,secondKey:second.key},{tmpPath:ready.path+'.tmp'});
  for(let i=0;i<1800&&!done.exists();i++)await Zotero.Promise.delay(200);
  if(!done.exists())throw new Error('Browser bridge timed out');
  const report=await IOUtils.readJSON(done.path);
  if(!report.ok)throw new Error('Browser integration: '+report.error);
  for(const label of report.tests)check(true,'Edge: '+label);
  a.revoke();return;
 }
 const origin='chrome-extension://'+'a'.repeat(32);
 const subtle=win.crypto.subtle,keys=await subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const pair={action:'pair',code:s.code,publicKey:await subtle.exportKey('jwk',keys.publicKey)};
 const call=async(data,status=200,from=origin)=>{
  const r=await a.request({headers:{origin:from},data});
  if(r[0]!==status)throw new Error('Unexpected Agent response '+r[0]+' expected '+status+' '+JSON.parse(r[2]).error);
  return JSON.parse(r[2]);
 };
 const sign=async body=>{
  const payload=JSON.stringify({...body,at:Date.now(),nonce:a.random()});
  const sig=await subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(payload));
  return {payload,signature:Array.from(new Uint8Array(sig),b=>b.toString(16).padStart(2,'0')).join('')};
 };
 const rpc=async(body,status)=>call(await sign(body),status);
 await call(pair,403,'https://www.sciencedirect.com');await call({...pair,code:'wrong'},403);
 check((await call(pair)).ok,'correct browser proof key paired');
 check(status().phase==='ready'&&status().pairingExpiresAt===null&&label().includes('已开启')&&
  label().includes('本次 Zotero')&&bar()?.textContent.includes('管理授权'),'paired native status shows destination, state and authorization controls');
 await call(pair,403);
 const m=await sign({action:'claim'});await call(m);await call(m,403);
 await call(await sign({action:'claim'}),403,'chrome-extension://'+'b'.repeat(32));
 check(true,'ordinary web origin, second pairing, wrong code, wrong origin and replay rejected');
 const input={action:'collect',url:'https://www.sciencedirect.com/science/article/pii/S0957417424010339',requestID:a.random()};
 const job=a.command(input),other=a.command({...input,requestID:a.random()});
 check(job.jobID===other.jobID&&job.jobID===a.command(input).jobID,'same article and replay use one job');
 let forbidden=false;
 try{a.command({...input,requestID:a.random(),collectionKey:'NOTALLOW'});}catch(e){forbidden=e.status===403&&e.code==='TARGET_NOT_AUTHORIZED';}
 check(forbidden,'an unapproved collection cannot receive Agent jobs');
 a.include(s,[second],true);
 check(status().collectionKey===second.key&&status().collections.length===2&&label().includes('Second Agent'),
  'switching the default keeps both authorized native collections');
 const claim=(await rpc({action:'claim'})).job;
 check(claim.id===job.jobID&&claim.targetID==='C'+collection.id&&!(await rpc({action:'claim'})).job,'one claim only, locked target');
 check(status().phase==='running'&&bar().textContent.includes('正在收藏'),'changing the default does not redirect a queued job');
 const j={jobID:job.jobID,lease:claim.lease};
 await rpc({...j,action:'report',state:'login_required',reason:'LOGIN_REQUIRED'});
 check(a.command({action:'collection-job',jobID:j.jobID}).state==='login_required'&&
  (await rpc({action:'claim'})).waiting==='login_required'&&label().includes('等待网站登录'),'login interruption is visible and remains resumable');
 a.command({action:'collection-resume',jobID:j.jobID,requestID:a.random()});
 const resumed=(await rpc({action:'claim'})).job;
 await rpc({...j,action:'authorize'},409);
 j.lease=resumed.lease;
 check((await rpc({...j,action:'authorize'})).ok,'old claim rejected, resumed job authorized');
 const item=new Zotero.Item('journalArticle');item.libraryID=s.libraryID;item.setField('title','Agent PDF check');
 item.setCollections([collection.id]);await item.saveTx();
 await rpc({...j,action:'report',state:'saved',itemKey:item.key,hasPDF:true});
 const read=()=>a.command({action:'collection-job',jobID:j.jobID});
 check(read().state==='metadata_only'&&read().itemKey===item.key&&!read().hasPDF,'no PDF success claim accepted without a native file');
 a.command({action:'collection-resume',jobID:j.jobID,requestID:a.random()});
 const retry=(await rpc({action:'claim'})).job;j.lease=retry.lease;
 check(retry.previousItemKey===item.key,'retry points at the same parent');
 const path=root.clone();path.append('agent-file.pdf');
 await IOUtils.writeUTF8(path.path,'%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
 await Zotero.Attachments.importFromFile({file:path,parentItemID:item.id,contentType:'application/pdf'});
 await rpc({...j,action:'authorize'});await rpc({...j,action:'report',itemKey:item.key,state:'saved'});
 check(read().state==='saved'&&read().hasPDF,'actual Zotero PDF file confirmed after resume');
 const next=a.command({...input,requestID:a.random(),url:'https://kns.cnki.net/kcms2/article/abstract?v=paperloop-test',collectionKey:second.key});
 const nextClaim=(await rpc({action:'claim'})).job,nextLease=nextClaim.lease;
 check(next.collectionKey===second.key&&nextClaim.targetID==='C'+second.id,'paired browser receives the requested second collection');
 a.command({action:'collection-cancel',requestID:a.random(),jobID:next.jobID});
 await rpc({action:'authorize',jobID:next.jobID,lease:nextLease},409);
 check(true,'cancel prevents write authorization');
 a.revoke();await rpc({action:'claim'},403);
 check(!status().enabled&&status().phase==='disconnected'&&label().includes('已关闭')&&!bar()&&a.menus.get(win).timer===null,
  'disconnect invalidates paired browser and removes transient status controls');
}

// Only the disposable live test host reaches this code. Snapshots use
// Gecko's own rendered document at double resolution, without overlays.
async function captureAgentView(win,root,element,filename){
 const rect=element.getBoundingClientRect(),canvas=win.document.createElementNS('http://www.w3.org/1999/xhtml','canvas');
 const height=filename==='agent-library.png'?Math.min(284,rect.height):rect.height;
 const box=new win.DOMRect(Math.ceil(rect.left),Math.ceil(rect.top),Math.floor(rect.width),Math.floor(height));
 const g=canvas.getContext('2d');
 if(box.width<240||box.height<100)throw new Error('Capture area unavailable');
 try{
  const snapshot=await win.browsingContext.currentWindowGlobal.drawSnapshot(box,2,'rgb(255,255,255)');
  canvas.width=snapshot.width;canvas.height=snapshot.height;g.drawImage(snapshot,0,0);snapshot.close();
 }catch(e){
  if(typeof g.drawWindow!=='function')throw e;
  canvas.width=box.width*2;canvas.height=box.height*2;g.scale(2,2);g.drawWindow(win,box.x,box.y,box.width,box.height,'rgb(255,255,255)');
 }
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 const out=root.clone();out.append(filename);
 await IOUtils.write(out.path,new Uint8Array(await blob.arrayBuffer()));
}
async function liveAgentMenu(win,collection,check,root,profile,ui,a){
 const delay=ms=>Zotero.Promise.delay(ms);
 const second=new Zotero.Collection();second.libraryID=collection.libraryID;second.name='阅读清单';await second.saveTx();
 const pane=win.ZoteroPane;
 win.resizeTo(1520,848);await delay(500);
 await pane.collectionsView.selectCollection(collection.id);await delay(450);await ui.sync(true);
 ui.openAgent();
 const path=name=>{const f=root.clone();f.append(name);return f.path;};
 const ready={port:Zotero.Prefs.get('httpServer.port'),profilePath:profile.path,libraryID:collection.libraryID,
  collectionKey:collection.key,secondKey:second.key,discovery:true};
 await IOUtils.writeJSON(path('agent-ready.json'),ready,{tmpPath:path('agent-ready.json.tmp')});
 const finish=path('agent-e2e.json');
 let capturedRunning=false;
 for(let n=0;n<1850&&!await IOUtils.exists(finish);n++){
  if(!a.active()&&a.availableBrowsers().length){
   ui.updateAgent(true);
   check(a.availableBrowsers().length===1&&!!ui.devices.querySelector('button'),'One signed browser in the native menu');
   ui.buttons.remember.click();
   ui.devices.querySelector('button').click();const s=a.active();
   check(s?.publicKey&&s.mode==='remember'&&s.collectionKey===collection.key,'Zotero menu approves one browser, no pairing code');
   ui.collectionPicker.value=second.key;ui.collectionPicker.dispatchEvent(new win.Event('change'));ui.buttons.grant.click();
   check(s.grants.has(second.key)&&s.collectionKey===collection.key,'Second destination added in place');
   ui.updateAgent(true);const toggle=()=>ui.collectionList.querySelector('[data-grant="'+second.key+'"]');
   toggle().click();check(!s.grants.get(second.key).enabled&&s.grants.get(collection.key).enabled,'Native switch affects only one target');
   toggle().click();check(s.grants.get(second.key).enabled,'Native switch restores access without re-pairing');
   ui.buttons.en.click();check(ui.collectionTitle.textContent==='Collections','Language switched in the menu');
   ui.buttons.zh.click();
  }
  const session=a.active(),rows=session&&a.recent(session);
  if(!capturedRunning&&rows?.[0]?.site==='arxiv'&&rows[0].state==='running'&&rows[1]?.hasPDF){
   ui.updateAgent(true);
   await delay(75);
   await captureAgentView(win,root,ui.root,'agent-running.png');
   capturedRunning=true;
  }
  await delay(200);
 }
 if(!await IOUtils.exists(finish))throw new Error('Live browser bridge timed out');
 const report=await IOUtils.readJSON(finish);
 if(!report.ok)throw new Error('Browser integration: '+report.error);
 for(const label of report.tests)check(true,'Edge: '+label);
 if(report.pdfs>=2){
  await pane.collectionsView.selectCollection(collection.id);await delay(800);await ui.sync(true);
  ui.openAgent();ui.updateAgent(true);ui.buttons.agent.blur();await delay(450);
  check(ui.tasks.querySelectorAll('.task-status.done').length===2,'Two PDF confirmations displayed by the native menu');
  const cards=[...ui.tasks.querySelectorAll('.task-card')];
  check(cards.every(card=>card.scrollHeight<=card.clientHeight+1),'Native task titles and PDF badges fit their buttons');
  await captureAgentView(win,root,ui.root,'agent-zotero.png');
  ui.buttons.en.click();ui.buttons.en.blur();await delay(500);
  await captureAgentView(win,root,ui.root,'agent-zotero-en.png');
  ui.buttons.zh.click();ui.buttons.agent.click();ui.buttons.mode.click();await delay(600);
  const items=collection.getChildItems().filter(i=>i.isRegularItem());
  for(const item of items){
   const index=pane.itemsView.getRowIndexByID?.(item.id);
   if(Number.isInteger(index)&&index>=0&&!pane.itemsView.isContainerOpen?.(index))await pane.itemsView.toggleOpenState?.(index);
  }
  await delay(550);await captureAgentView(win,root,ui.native,'agent-library.png');
 }
 a.revoke();check(!a.active()&&!Zotero.Prefs.get(a.trustPref),'Isolated grant removed');
}

async function testAgentRestart(win,libraryID,check,root,profile,round){
 const a=Zotero.PaperLoopAgent,delay=ms=>Zotero.Promise.delay(ms);
 await a.starting;
 const path=name=>{const file=root.clone();file.append(name);return file.path;};
 const prior=round===2&&await IOUtils.readJSON(path('reconnect-ready.json'));
 const create=async name=>{const c=new Zotero.Collection();c.libraryID=libraryID;c.name=name;await c.saveTx();return c;};
 const c=prior?Zotero.Collections.getByLibraryAndKey(libraryID,prior.collectionKey):await create('A');
 const d=prior?Zotero.Collections.getByLibraryAndKey(libraryID,prior.secondKey):await create('B');
 const ui=Zotero.PaperLoopWorkbench.controllers.get(win);
 if(round===2){
  const s=a.active();
  check(s?.publicKey&&s.mode==='remember'&&!s.jobs.size&&!s.lastSeen,'Restart restores public identity with no jobs or stale heartbeat');
  check(s.grants.get(c.key).enabled&&!s.grants.get(d.key).enabled&&s.collectionKey===c.key,'Restart keeps each individual switch');
  check(s.paused,'Restart preserves global pause');
  check(Zotero.Prefs.get('paperloop.language')==='en','The native language preference survives restart');
 }
 await win.ZoteroPane.collectionsView.selectCollection(c.id);await delay(500);await ui.sync(true);ui.openAgent();
 const ready=path(prior?'agent-ready.json':'reconnect-ready.json');
 await IOUtils.writeJSON(ready,{port:Zotero.Prefs.get('httpServer.port'),profilePath:profile.path,libraryID,collectionKey:c.key,
  secondKey:d.key,discovery:true,restart:round},{tmpPath:ready+'.tmp'});
 const done=path(prior?'agent-e2e.json':'reconnect-done.json');
 for(let i=0;i<550&&!await IOUtils.exists(done);i++){
  if(round===1&&!a.active()&&a.availableBrowsers().length){
   ui.updateAgent(true);ui.buttons.remember.click();ui.devices.querySelector('button').click();ui.buttons.en.click();
   ui.collectionPicker.value=d.key;ui.collectionPicker.dispatchEvent(new win.Event('change'));ui.buttons.grant.click();
   check(a.active()?.grants.size===2,'Two authorized destinations before restart');
  }
  await delay(180);
 }
 const report=await IOUtils.readJSON(done);
 check(report.ok,report.error||'Isolated browser connected');
 for(const name of report.tests)check(true,'Edge: '+name);
 if(round===1){
  const s=a.active();
  check(s.mode==='remember'&&s.paused&&!s.grants.get(d.key).enabled,'Verified signed browser controls before shutdown');
  Services.prefs.savePrefFile(null);
 }else{
  check(!a.active()&&!Zotero.Prefs.get(a.trustPref),'Browser disconnect permanently cleared the remembered device');
 }
}
