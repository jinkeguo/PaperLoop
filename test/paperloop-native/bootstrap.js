/* Test-only: refuses to run against any personal profile or data directory. */
function startup(addonData) {
  // Do not hold the host's addon startup open while using its note editor.
  Zotero.Promise.delay(0).then(()=>runTests(addonData)).catch(error=>Zotero.logError(error));
}
async function runTests(addonData) {
  await Zotero.initializationPromise;
  const profile=Services.dirsvc.get('ProfD',Ci.nsIFile),root=profile.parent;
  const normalize=value=>String(value).replace(/\\/g,'/').toLowerCase();
  if(!/^paperloop-native-test-[a-f0-9-]+$/.test(root.leafName)||profile.leafName!=='profile'
    ||normalize(Zotero.DataDirectory.dir)!==normalize(root.path+'/data'))return;
  const result={ok:false,host:Zotero.version,tests:[]};
  const first=root.clone();first.append('reconnect-first.json');
  const restart=Zotero.Prefs.get('paperloop.test.agentReconnect')?(first.exists()?2:1):0;
  let editor;
  const check=(value,label)=>{if(!value)throw new Error(label);result.tests.push(label);};
  try {
    const packageFile=profile.clone();packageFile.append('extensions');packageFile.append('paperloop-doi-bridge@paperloop.app.xpi');
    const stream=Cc['@mozilla.org/network/file-input-stream;1'].createInstance(Ci.nsIFileInputStream);
    const digest=Cc['@mozilla.org/security/hash;1'].createInstance(Ci.nsICryptoHash);
    try{stream.init(packageFile,0x01,0,0);digest.init(digest.SHA256);digest.updateFromStream(stream,stream.available());result.packageSHA256=Array.from(digest.finish(false),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');}finally{stream.close();}
    for(let i=0;i<200&&!Zotero.Server.Endpoints['/connector/paperloop/notebook'];i++)await Zotero.Promise.delay(100);
    const Resolve=Zotero.Server.Endpoints['/connector/paperloop/resolve'];
    const Notebook=Zotero.Server.Endpoints['/connector/paperloop/notebook'];
    // Use the real local HTTP dispatch, not a direct endpoint method call.
    // The port belongs only to this disposable profile.
    const request=async(Type,data)=>{
      const endpoint=Object.keys(Zotero.Server.Endpoints).find(path=>Zotero.Server.Endpoints[path]===Type);
      if(!endpoint)throw new Error('Missing native endpoint');
      const response=await Zotero.HTTP.request('POST','http://127.0.0.1:'+Zotero.Prefs.get('httpServer.port')+endpoint,{
        body:JSON.stringify(data),headers:{'Content-Type':'application/json','Zotero-Allowed-Request':'1','User-Agent':'Mozilla/5.0 PaperLoop isolated regression'},timeout:15000
      });
      return JSON.parse(response.responseText);
    };
    check(!!Resolve&&!!Notebook,'packaged plugin endpoints loaded');
    // initializationPromise precedes collection/item UI binding on Zotero 7.
    // Connector session.update() selects its destination in that UI.
    if(Zotero.uiReadyPromise)await Zotero.uiReadyPromise;
    if(/^7\./.test(Zotero.version)){
      for(let i=0;i<300&&!Zotero.getActiveZoteroPane()?.collectionsView?.itemTreeView;i++)await Zotero.Promise.delay(100);
      check(!!Zotero.getActiveZoteroPane()?.collectionsView?.itemTreeView,'Zotero 7 collection and item views ready');
    }
    const lib=Zotero.Libraries.userLibraryID,target='L'+lib;
    if(restart){
      Services.scriptloader.loadSubScript(addonData.rootURI+'agent-tests.js');
      await testAgentRestart(Zotero.getMainWindow(),lib,check,root,profile,restart);
      result.ok=true;
    }else{
    const collection=new Zotero.Collection();collection.libraryID=lib;collection.name=Zotero.Prefs.get('paperloop.test.agentLive')?'语言模型':'Isolated fallback collection';await collection.saveTx();
    const targetID='C'+collection.id;
    if(Zotero.Prefs.get('paperloop.test.agentE2E')){
      Services.scriptloader.loadSubScript(addonData.rootURI+'agent-tests.js');
      await testAgentBridge(Zotero.getMainWindow(),collection,check,root,profile,true);
      result.ok=true;
    }else{
    const sessionID=Zotero.Utilities.randomString(24),id='fallback-no-doi';
    const incoming={id,itemType:'journalArticle',title:'Isolated Embedded Metadata fallback without DOI',url:'https://example.invalid/fallback',creators:[],tags:[],notes:[],attachments:[]};
    const base={eventID:Zotero.Utilities.randomString(24),targetID,note:'<h1>PaperLoop 思考</h1>',items:[incoming]};
    const before=await request(Resolve,base);
    check(before.sessionResolution&&before.items[0].status==='new','no-DOI item is not guessed before saving');
    const session=Zotero.Server.Connector.SessionManager.create(sessionID,'saveItems',{data:{sessionID,uri:incoming.url,items:[incoming]},headers:{}});
    await session.update(target);await session.saveItems(target);await session.update(targetID);
    const item=session.getItemByConnectorKey(id);
    check(item?.isRegularItem()&&!item.getField('DOI'),'real Connector session saves DOI-less metadata');
    const resolved=await request(Resolve,{...base,sessionID});
    const identity=resolved.items[0];
    check(identity.itemKey===item.key&&identity.libraryID===lib&&!!identity.noteKey,'session identity resolves native parent and PaperLoop note');
    check(item.getCollections().includes(collection.id),'selected collection is retained');
    const repeated=await request(Resolve,{...base,sessionID});
    check(repeated.items[0].noteKey===identity.noteKey&&item.getNotes().length===1,'repeating resolution reuses one note');
    const invalid=await request(Resolve,{...base,sessionID,items:[{...incoming,id:'wrong-connector-key'}]});
    check(invalid.items[0].status==='new','unrelated connector key is not linked by title');
    const expired=await request(Resolve,{...base,sessionID:'nonexistent-session'});
    check(expired.items[0].status==='new','missing session does not guess a parent');
    const Snapshot=Zotero.Server.Endpoints['/connector/paperloop/add-snapshot'];
    check(!!Snapshot,'packaged snapshot endpoint loaded');
    const snapshotData={libraryID:lib,itemKey:item.key,url:'https://kns.cnki.net/kcms2/article/abstract?v=isolated-fixture',snapshotContent:'<!doctype html><html><head><meta charset="utf-8"><title>Snapshot fixture</title></head><body>Isolated CNKI article text</body></html>'};
    const snapshots=await Promise.all([request(Snapshot,snapshotData),request(Snapshot,snapshotData)]);
    check(snapshots[0].attachmentKey===snapshots[1].attachmentKey&&snapshots.filter(r=>r.created).length===1,'simultaneous native snapshot requests create one attachment');
    const snapshotItem=await Zotero.Items.getByLibraryAndKeyAsync(lib,snapshots[0].attachmentKey);
    check(snapshotItem.parentItemID===item.id&&snapshotItem.attachmentContentType==='text/html'&&await snapshotItem.fileExists(),'snapshot is an actual HTML file under the saved parent');
    check((await Zotero.File.getContentsAsync(await snapshotItem.getFilePathAsync())).includes('Isolated CNKI article text'),'stored snapshot contains captured article text');
    const snapshotState=await request(Zotero.Server.Endpoints['/connector/paperloop/state'],{libraryID:lib,itemKey:item.key});
    check(snapshotState.hasSnapshot&&snapshotState.snapshotAttachmentKey===snapshotItem.key,'document state reports a usable native snapshot');
    const win=Zotero.getMainWindow(),canvas=win.document.createElementNS('http://www.w3.org/1999/xhtml','canvas');canvas.width=160;canvas.height=100;canvas.getContext('2d').fillRect(0,0,160,100);
    const nativeTarget={libraryID:lib,itemKey:item.key};
    let state=await request(Notebook,{...nativeTarget,action:'add-image',base64:canvas.toDataURL('image/png').split(',')[1],width:160,height:100,caption:'Fallback figure'});
    const html='<div data-schema-version="9"><h1>PaperLoop 思考</h1><table><tbody><tr><th data-colwidth="330"><p>PaperLoop · 笔记</p></th><th data-colwidth="270"><p>关联图片</p></th></tr><tr><td data-colwidth="330"><p>Saved after translator fallback</p></td><td data-colwidth="270"><p><img data-attachment-key="'+state.imageKey+'" width="160" height="100"></p></td></tr></tbody></table></div>';
    state=await request(Notebook,{...nativeTarget,action:'save',baseHTML:state.noteHTML,noteHTML:html});
    const note=await Zotero.Items.getByLibraryAndKeyAsync(lib,state.noteKey);
    check(note.getNote().includes('Saved after translator fallback')&&note.getAttachments().length===1,'DOI-less saved parent accepts real text and image note');
    editor=win.document.createXULElement('note-editor');editor.style.cssText='position:fixed;left:0;top:0;width:1000px;height:800px';win.document.documentElement.append(editor);editor.mode='edit';editor.item=note;
    await editor._initPromise;await Zotero.Promise.delay(500);
    const iw=editor._editorInstance._iframeWindow.wrappedJSObject,cells=[...iw.document.querySelector('.ProseMirror table').rows[0].cells];
    const widths=cells.map(cell=>cell.getBoundingClientRect().width);result.widths=widths;
    check(cells.length===2&&iw.document.querySelector('.ProseMirror img'),'real native editor retains two-column structure and image');
    if(widths.every(width=>width>0))check(Math.abs(widths[0]/widths[1]-330/270)<.12,'visible native columns retain 55:45 geometry');
    else result.geometryNotMeasured='Test window is hidden; DOM/content checks only';
    editor.remove();editor=null;
    const scope={Zotero:{},document:new win.DOMParser().parseFromString('<body></body>','text/html'),DOMParser:win.DOMParser,crypto:win.crypto};
    for(const name of ['paperLoopFlow_inject.js','paperLoopSync_inject.js'])Services.scriptloader.loadSubScript(addonData.rootURI+name,scope);
    const keys=[new win.DOMParser().parseFromString(note.getNote(),'text/html').querySelector('img').getAttribute('data-attachment-key')];
    for(const color of ['#ad623b','#6487a3']){canvas.getContext('2d').fillStyle=color;canvas.getContext('2d').fillRect(0,0,160,100);state=await request(Notebook,{...nativeTarget,action:'add-image',base64:canvas.toDataURL('image/png').split(',')[1],width:160,height:100,caption:'Sync fixture'});keys.push(state.imageKey);}
    const makeFlow=html=>{const flow=Object.create(scope.Zotero.PaperLoopFlow.prototype);Object.assign(flow,{editor:scope.document.createElement('div'),store:scope.document.createElement('div'),mapping:{},update(){}});flow.editor.innerHTML=html;flow.reset();return flow;};
    const source='<div class="paperloop-entry pl-entry-native-test pl-ref-'+keys[0]+' pl-ref-'+keys[1]+'"><h3>First paragraph</h3><p><strong>Native base text</strong></p></div><div class="paperloop-entry pl-ref-'+keys[2]+'"><h3>Second paragraph</h3><p>Browser base text</p></div>'+keys.map((key,i)=>'<p><img data-attachment-key="'+key+'" alt="Test image '+i+'" width="160" height="100"></p>').join('');
    state=await request(Notebook,{...nativeTarget,action:'save',baseHTML:state.noteHTML,noteHTML:'<div data-schema-version="9"><h1>PaperLoop 思考</h1>'+makeFlow(source).serialized()+'</div>'});
    const baseForSync=state.noteHTML;
    editor=win.document.createXULElement('note-editor');editor.style.cssText='position:fixed;left:0;top:0;width:1000px;height:800px';win.document.documentElement.append(editor);editor.mode='edit';editor.item=note;await editor._initPromise;await Zotero.Promise.delay(700);
    const syncWindow=editor._editorInstance._iframeWindow.wrappedJSObject;
    const normalized=syncWindow.getDataSync(false).html;
    result.sync={baseHTML:baseForSync,normalizedHTML:normalized};
    check(scope.Zotero.PaperLoopSync.equal(baseForSync,normalized),'actual native normalization is semantically equal to browser HTML');
    const core=syncWindow._currentEditorInstance._editorCore,json=JSON.parse(JSON.stringify(core.view.state.doc.toJSON()));let insertion;
    function locate(node,pos,isRoot=false){if(node.type==='text'){if(insertion===undefined&&node.text.includes('Native base text'))insertion=pos+node.text.length;return node.text.length;}let size=0;for(const child of node.content||[])size+=locate(child,pos+(isRoot?0:1)+size);return node.content?size+2:1;}
    locate(json,0,true);check(insertion!==undefined,'actual native editable paragraph located');
    // Reading getDataSync(true) doesn't cancel the editor's scheduled save.
    // Wait for the normal update and transaction instead of injecting a second write.
    core.view.dispatch(core.view.state.tr.insertText(' + native change',insertion));
    const nativeSaved=()=>note.getNote().includes('+ native change')&&!syncWindow.getDataSync(true);
    const nativeDeadline=Date.now()+10000;
    while(!nativeSaved()&&Date.now()<nativeDeadline)await Zotero.Promise.delay(50);
    await Zotero.DB.waitForTransaction?.();
    check(nativeSaved(),'native editor autosave commits before the browser merge');
    const nativeChanged=note.getNote(),browserChanged=baseForSync.replace('Browser base text','Browser base text + browser change');
    const merged=scope.Zotero.PaperLoopSync.merge(baseForSync,browserChanged,nativeChanged);
    check(merged.ok&&merged.html.includes('+ native change')&&merged.html.includes('+ browser change'),'actual native and browser edits merge without dropping either side');
    const mergedDoc=new win.DOMParser().parseFromString(merged.html,'text/html');mergedDoc.querySelector('h1').remove();
    const finalHTML='<div data-schema-version="9"><h1>PaperLoop 思考</h1>'+makeFlow(mergedDoc.querySelector('div[data-schema-version]').innerHTML).serialized()+'</div>';
    state=await request(Notebook,{...nativeTarget,action:'save',baseHTML:nativeChanged,noteHTML:finalHTML});
    await Zotero.Promise.delay(1500);
    result.afterMerge={returnedKey:state.noteKey,key:note.key,attachments:note.getAttachments(),html:note.getNote(),editors:Zotero.Notes._editorInstances.filter(e=>e._item?.id===note.id).map(e=>({disabled:e._disableSaving,publicDisabled:e.disableSaving,id:e.instanceID}))};
    check(state.noteKey===note.key&&note.getAttachments().length===3&&note.getNote().includes('+ native change')&&note.getNote().includes('+ browser change'),'merged note reuses one native note and all three image attachments');
    for(const key of keys){const image=await request(Notebook,{...nativeTarget,action:'image',imageKey:key});check(image.dataURI.startsWith('data:image/png'),'native image readable after merged save '+key);}
    let repeatBase=state.noteHTML;
    for(let attempt=0;attempt<3;attempt++){
      try{state=await request(Notebook,{...nativeTarget,action:'save',baseHTML:repeatBase,noteHTML:repeatBase.replace('+ browser change','+ browser change + second save')});break;}
      catch(error){if(error.status!==409||attempt===2)throw error;const fresh=await request(Notebook,{...nativeTarget,action:'read'});check(scope.Zotero.PaperLoopSync.equal(repeatBase,fresh.noteHTML),'repeat-save retry is only native normalization');repeatBase=fresh.noteHTML;}
    }
    await Zotero.Promise.delay(1500);
    result.repeatSave={base:repeatBase,returned:state.noteHTML,actual:note.getNote()};
    check(note.getNote().includes('+ second save')&&note.getNote().includes('+ native change'),'repeated browser save survives open native editors');
    result.sync={baseHTML:baseForSync,normalizedHTML:normalized,nativeHTML:nativeChanged,mergedHTML:state.noteHTML};
    editor?.remove();editor=null;
    Services.scriptloader.loadSubScript(addonData.rootURI+'workbench-tests.js');
    await testWorkbench(win,item,check,root);
    Services.scriptloader.loadSubScript(addonData.rootURI+'workbench-api-tests.js');
    await testWorkbenchAPI(win,item,check,root);
    Services.scriptloader.loadSubScript(addonData.rootURI+'agent-tests.js');
    await testAgentBridge(win,collection,check,root,profile,false);
    result.ok=true;
    }
    }
  }catch(error){result.error=String(error)+'\n'+(error.stack||'');Zotero.logError(error);}
  try{editor?.remove();}catch(_){}
  result.passed=result.tests.length;const reportFile=root.clone();reportFile.append(restart===1?'reconnect-first.json':'report.json');await IOUtils.writeJSON(reportFile.path,result);
  if(normalize(Zotero.DataDirectory.dir)===normalize(root.path+'/data'))Services.startup.quit(Services.startup.eForceQuit);
}
function shutdown(){}function install(){}function uninstall(){}
