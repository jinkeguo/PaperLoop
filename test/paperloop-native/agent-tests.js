// Called only after bootstrap has verified the disposable data and profile paths.
async function testAgentBridge(win,collection,check,root,profile,realBrowser) {
 const a=Zotero.PaperLoopAgent;
 check(a?.registered&&a.menus.has(win),'Agent authorization menu attached in native host');
 const status=()=>a.command({action:'agent-status'}),label=()=>a.menus.get(win).node.getAttribute('label');
 const bar=()=>win.document.getElementById('paperloop-agent-status');
 check(!status().enabled&&status().phase==='disabled'&&label().includes('未开启')&&!bar(),'agent visibly disabled by default');
 const ui=Zotero.PaperLoopWorkbench.controllers.get(win);
 ui.updateAgent();ui.buttons.agent.click();
 check(!ui.buttons.agent.hidden&&!ui.agentInfo.hidden&&ui.buttons.configure.textContent.includes('开始配对'),'inline Agent control explains pairing before authorization');
 const s=a.begin(collection);
 ui.updateAgent();
 check(ui.agentSlot.contains(bar())&&!ui.agentInfo.textContent.includes(s.code)&&ui.buttons.configure.hidden,'one inline pairing action and no code in task overview');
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
  label().includes('到期')&&bar()?.textContent.includes('管理授权'),'paired native status shows destination, state and authorization controls');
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
