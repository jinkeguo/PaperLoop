async function testWorkbenchAPI(win,item,check,root){
 const profile=Services.dirsvc.get('ProfD',Ci.nsIFile),file=profile.clone();file.append('paperloop-cli.json');
 const config=await IOUtils.readJSON(file.path),board=Zotero.PaperLoopWorkbench,c=board.controllers.get(win);
 const endpoint='http://127.0.0.1:'+config.port+config.path;
 const request=async(data,expected=200,token=config.token)=>{
  const response=await Zotero.HTTP.request('POST',endpoint,{body:JSON.stringify(data),headers:{'Content-Type':'application/json','X-PaperLoop-CLI-Token':token,'Zotero-Allowed-Request':'1'},successCodes:false});
  check(response.status===expected,'CLI native HTTP '+data.action+' status '+response.status+' expected '+expected);
  return JSON.parse(response.responseText);
 };
 const status=await request({action:'status'});check(status.pluginVersion==='0.5.15','CLI version reports packaged plugin');
 await request({action:'status'},403,'wrong');
 const targets=await request({action:'targets'});check(targets.libraries.some(l=>l.libraryID===item.libraryID),'CLI discovers native library');
 const target={libraryID:item.libraryID,collectionKey:win.ZoteroPane.getSelectedCollection().key};
 let state=await request({...target,action:'list'});check(state.rows.length===2,'CLI list reads same current collection');
 const fixture=root.clone();fixture.append('cli-fixture.json');
 await IOUtils.writeJSON(fixture.path,{...target,profilePath:profile.path,keys:state.rows.map(r=>r.itemKey)});
 const script=Zotero.Prefs.get('paperloop.test.cliScript');
 check(!!script,'isolated launch provides actual PowerShell client test');
 await Zotero.Utilities.Internal.exec('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',script,'-Fixture',fixture.path]);
 const reportPath=root.clone();reportPath.append('cli-report.json');const report=await IOUtils.readJSON(reportPath.path);
 check(report.ok&&report.tests.length>=10,'real Windows PowerShell client passed '+report.tests.length+' end-to-end checks');
 for(const label of report.tests)check(true,'PowerShell: '+label);
 await c.sync(true);state=await request({...target,action:'list'});
 check(state.rows.filter(r=>!r.excluded).map(r=>r.itemKey).join()===c.ordered().filter(r=>!r.excluded).map(r=>r.key).join(),'CLI order and native display agree');
 check(state.rows.filter(r=>r.excluded).length===c.rows().filter(r=>r.excluded).length,'CLI gray state and native display agree');
 const key=state.rows[0].itemKey;
 await request({...target,action:'gray',itemKeys:[key],revision:state.revision,requestID:'native-stale-revision-request',},200);
 await request({...target,action:'restore',itemKeys:[key],revision:state.revision,requestID:'native-stale-revision-request-2'},409);
 const next=board.load(c.pref);next.word={...(next.word||{}),at:'external-ui-edit'};board.save(c.pref,next);await c.sync(true);
 state=await request({...target,action:'list'});
 await request({...target,action:'undo',revision:state.revision,requestID:'native-undo-ui-conflict-request'},409);
 check(board.load(c.pref).word.at==='external-ui-edit','CLI refused undo preserves later UI data');
}
