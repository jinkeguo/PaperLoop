// Real pointer/keyboard tests of the shipped inline UI with a small Zotero API fixture.
const path=require('node:path'),assert=require('node:assert/strict');
let chromium;
try{({chromium}=require('playwright'));}catch{
 ({chromium}=require(path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')));
}
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 const page=await browser.newPage({viewport:{width:950,height:720},deviceScaleFactor:1.5}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<style>html,body{color-scheme:light dark;margin:0;height:100%}#zotero-items-pane-container{display:flex;flex-direction:column;height:100%}#zotero-items-pane{flex:1}</style><div id="zotero-items-pane-container"><div id="zotero-items-pane">Native Zotero list</div></div>');
 await page.evaluate(()=>{
  window.testPrefs=new Map();window.testItems=Array.from({length:4},(_,i)=>({id:i+1,key:'ITEM000'+i,libraryID:1,deleted:false,isRegularItem:()=>true,getField:f=>({title:'Paper '+(i+1),firstCreator:'Author',date:'2024'}[f]||'')}));
  const ref={libraryID:1,key:'COLLECT1',name:'Test collection',getChildItems:()=>testItems};window.testRow={id:'C1',ref,isCollection:()=>true,isLibrary:()=>false};
  window.Zotero={Prefs:{get:k=>testPrefs.get(k),set:(k,v)=>testPrefs.set(k,v)},Items:{getAll:async()=>testItems},Notifier:{registerObserver:()=>1,unregisterObserver:()=>{}},logError:e=>{throw e;}};
  window.ZoteroPane={getCollectionTreeRow:()=>testRow,getSelectedLibraryID:()=>1,itemsView:{get collectionTreeRow(){return testRow;},getSortedItems:()=>testItems,onRefresh:{addListener(){},removeListener(){}}},selectItem:async()=>{},onItemTreeActivate:()=>{}};
 });
 for(const name of ['workbench-style.js','workbench-inline.js','paperloop-agent.js'])
  await page.addScriptTag({path:path.resolve(__dirname,'../zotero-plugin',name)});
 await page.addScriptTag({path:path.resolve(__dirname,'../zotero-plugin/workbench.js')});
 await page.evaluate(()=>{window.ui=new PaperLoopWorkbenchInline(PaperLoopWorkbench,window);});
 await page.locator('[data-id]').first().waitFor();
 const rows=()=>page.locator('[data-id]').evaluateAll(ns=>ns.map(n=>n.dataset.id));
 const drag=async(from,to,after=false)=>{const a=await page.locator(`[data-id="1:ITEM000${from}"] .pl-title`).boundingBox(),b=await page.locator(`[data-id="1:ITEM000${to}"]`).boundingBox();await page.mouse.move(a.x+25,a.y+8);await page.mouse.down();await page.mouse.move(b.x+80,b.y+(after?b.height-2:2),{steps:12});assert.equal(await page.locator(after?'.pl-after':'.pl-before').count(),1);await page.mouse.up();await page.waitForFunction(()=>!ui.busy&&!ui.syncing);};
 await drag(0,3,true);assert.deepEqual(await rows(),['1:ITEM0001','1:ITEM0002','1:ITEM0003','1:ITEM0000']);
 await page.locator('[data-action=undo]').click();assert.equal((await rows())[0],'1:ITEM0000');
 await drag(3,0);assert.equal((await rows())[0],'1:ITEM0003');
 await page.locator('[data-id="1:ITEM0003"] .pl-title').click();await page.keyboard.press('Alt+ArrowDown');await page.waitForFunction(()=>!ui.busy);assert.equal((await rows())[1],'1:ITEM0003');
 await page.locator('[data-action=gray]').click();await page.waitForFunction(()=>!ui.busy);assert.equal((await rows()).at(-1),'1:ITEM0003');assert.equal(await page.locator('.pl-gray .pl-num').innerText(),'—');
 await page.locator('[data-action=gray]').click();await page.waitForFunction(()=>!ui.busy);assert.equal(await page.locator('.pl-gray').count(),0);
 const before=await rows(),a=await page.locator('[data-id="1:ITEM0000"]').boundingBox(),b=await page.locator('[data-id="1:ITEM0002"]').boundingBox();
 await page.mouse.move(a.x+80,a.y+8);await page.mouse.down();await page.mouse.move(b.x+80,b.y+2,{steps:8});await page.keyboard.press('Escape');await page.mouse.up();assert.deepEqual(await rows(),before);
 await page.locator('[data-action=mode]').click();await page.waitForFunction(()=>!ui.busy);assert.equal(await page.locator('#zotero-items-pane').isVisible(),true);
 await page.locator('[data-action=mode]').click();await page.waitForFunction(()=>!ui.busy);assert.equal(await page.locator('#zotero-items-pane').isVisible(),false);
 await page.setViewportSize({width:340,height:600});await page.waitForTimeout(80);assert.ok(await page.locator('#paperloop-inline-board').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
 await page.evaluate(async()=>{
  const data=[
   ['环氧树脂快速固化体系的研究进展','李明 等','2025'],
   ['Cure kinetics of epoxy networks at low temperatures','Smith et al.','2024'],
   ['动态力学分析在固化过程监测中的应用','陈雨 等','2024'],
   ['Modeling gelation and vitrification in thermosets','Martin et al.','2023'],
   ['潜伏型固化剂的活化机理与性能调控','张远 等','2023'],
   ['In situ monitoring of crosslink density by infrared spectroscopy','Park et al.','2022'],
   ['树脂基复合材料成型过程中的温度场','周航 等','2021'],
   ['Thermal relaxation in polymer networks','Miller et al.','2020']
  ];
  testItems=data.map(([title,firstCreator,date],i)=>({id:i+1,key:'ITEM000'+i,libraryID:1,deleted:false,
   isRegularItem:()=>true,getField:f=>({title,firstCreator,date}[f]||'')}));
  testRow.ref.name='环氧树脂固化动力学';
  ZoteroPane.getSelectedCollections=()=>[testRow.ref];
  const state={word:{path:'固化动力学综述.docx',unknown:[]},
   rows:testItems.map((item,i)=>({id:'1:'+item.key,key:item.key,libraryID:1,citation:i<4?i+1:null,excluded:i>=6}))};
  PaperLoopWorkbench.save(ui.pref,state);await ui.sync(true);
  document.createXULElement=tag=>document.createElement(tag);
  const popup=document.createElement('div');popup.hidden=true;popup.id='menu_ToolsPopup';document.body.append(popup);
  Zotero.PaperLoopAgent=PaperLoopAgent;
  PaperLoopAgent.registered=true;PaperLoopAgent.attach(window);ui.updateAgent();
 });
 await page.locator('[data-action=agent]').click();
 assert.equal(await page.locator('[data-action=configure]').isEnabled(),true);
 await page.evaluate(()=>{
  const grants=new Map([['A',{collectionName:testRow.ref.name,collectionKey:'A',targetID:'C1',libraryID:1,enabled:true}],['B',{collectionName:'热分析',collectionKey:'B',targetID:'C2',libraryID:1,enabled:true}]]);
  Zotero.Libraries={get:()=>({libraryType:'user',editable:true})};
  Zotero.Collections={getByLibrary:()=>[],getByLibraryAndKey:(id,key)=>({id:key==='A'?1:2,libraryID:id,key,name:grants.get(key)?.collectionName})};
  const jobs=new Map(['saved','saved','saved','metadata_only','saved','saved','saved','saved','queued'].map((state,i)=>
   [i,{itemKey:state==='saved'?'ITEM000'+i:null,site:i%2?'sciencedirect':'cnki',state,hasPDF:state==='saved',collectionKey:'A',title:testItems[i%8]?.getField('title')||'Article '+i}]));
  PaperLoopAgent.session={publicKey:{},mode:'session',channel:'test',browser:'Edge',collectionKey:'A',libraryID:1,lastSeen:Date.now(),revision:1,grants,jobs,lastClaimedJobID:7,collectionName:testRow.ref.name};
  PaperLoopAgent.refresh();ui.updateAgent();
 });
 assert.equal(await page.locator('.task-list .task-card').count(),2);
 assert.match(await page.locator('.section-head .conn-sub').innerText(),/7 篇含 PDF/);
 // A single paper may be filed under two collections without a second PDF.
 await page.evaluate(()=>{const jobs=PaperLoopAgent.session.jobs;jobs.set(9,{...jobs.get(0),collectionKey:'B'});ui.updateAgent(true);});
 assert.match(await page.locator('.section-head .conn-sub').innerText(),/7 篇含 PDF/);
 await page.evaluate(()=>{PaperLoopAgent.session.jobs.delete(9);ui.updateAgent(true);});
 assert.equal(await page.locator('.switch').count(),2);
 await page.locator('.switch').first().click();
 assert.equal(await page.locator('.switch').first().getAttribute('aria-checked'),'false');
 assert.equal(await page.locator('.switch').last().getAttribute('aria-checked'),'true');
 assert.equal(await page.evaluate(()=>PaperLoopAgent.session.collectionKey),'B');
 await page.locator('.switch').first().click();
 await page.locator('.default-btn').first().click();
 await page.locator('[data-action=pause]').click();assert.equal(await page.evaluate(()=>PaperLoopAgent.session.paused),true);
 await page.locator('[data-action=pause]').click();assert.equal(await page.evaluate(()=>PaperLoopAgent.session.paused),false);
 await page.locator('[data-action=en]').click();assert.equal(await page.locator('.section-title').first().innerText(),'Collections');
 await page.locator('[data-action=zh]').click();
 await page.locator('.search-input').fill('gelation');assert.equal((await rows()).length,1);
 await page.locator('.search-input').fill('');
 assert.equal(await page.locator('#paperloop-agent-slot button').count(),1);
 await page.evaluate(()=>{const a=PaperLoopAgent;a.session.jobs.get(8).state='login_required';a.refresh();ui.updateAgent();});
 assert.match(await page.locator('.conn-label').innerText(),/等待网站登录/);
 assert.match(await page.locator('.task-list').innerText(),/等待登录/);
 await page.evaluate(()=>{const a=PaperLoopAgent;a.session.jobs.delete(8);a.refresh();ui.updateAgent();});
 await page.locator('[data-filter=uncited]').click();
 assert.deepEqual(await page.locator('.pl-num').allTextContents(),['05','06']);
 await page.locator('[data-filter=gray]').click();
 assert.equal((await rows()).length,2);
 await page.locator('[data-filter=all]').click();
 await page.evaluate(()=>{ui.state.rows[1].citation=null;PaperLoopWorkbench.save(ui.pref,ui.state);return ui.sync(true);});
 await page.locator('[data-filter=cited]').click();
 await page.locator('[data-id="1:ITEM0000"]').click();
 await page.keyboard.press('Alt+ArrowDown');await page.waitForFunction(()=>!ui.busy);
 assert.deepEqual(await page.evaluate(()=>ui.state.rows.slice(0,3).map(r=>r.key)),['ITEM0002','ITEM0001','ITEM0000']);
 await page.locator('[data-action=undo]').click();await page.locator('[data-filter=all]').click();
 await page.evaluate(async()=>{ui.state.rows[1].citation=2;PaperLoopWorkbench.save(ui.pref,ui.state);await ui.sync(true);ui.select('1:ITEM0002');ui.list.blur();ui.list.scrollTop=0;});
 await page.mouse.move(1,1);
 for(const [width,height,scheme] of [[340,650,'light'],[880,785,'light'],[880,785,'dark']]){
  if(scheme==='dark')await page.evaluate(()=>{
   const a=PaperLoopAgent;
   a.session.jobs.set(8,{site:'cnki',state:'verification_required',collectionKey:'B'});
   a.session.lastClaimedJobID=8;a.refresh();ui.updateAgent();
  });
  await page.setViewportSize({width,height});await page.emulateMedia({colorScheme:scheme});await page.waitForTimeout(120);
  assert.ok(await page.locator('#paperloop-inline-board,.pl-tools,.pl-top,.pl-controls,.pl-list,.pl-detail').evaluateAll(ns=>ns.every(n=>n.scrollWidth<=n.clientWidth+1)));
  if(process.env.PAPERLOOP_PREVIEW_DIR)await page.screenshot({path:path.join(process.env.PAPERLOOP_PREVIEW_DIR,'workbench-'+scheme+'-'+width+'.png')});
 }
 await page.evaluate(()=>{PaperLoopAgent.detach(window);ui.dispose();});assert.equal(await page.locator('#zotero-items-pane').isVisible(),true);assert.equal(await page.locator('#paperloop-inline-board').count(),0);
 assert.deepEqual(errors,[]);console.log('PASS real whole-row pointer drag before/after, last-position drop, insertion line, Escape, undo, native-mode toggle, gray/restore, repeated keyboard moves, filter positions, Agent job states, light/dark, narrow layout and disposal (fixture APIs).');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
