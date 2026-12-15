'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const prefs=new Map(),controllers=new Map();let reads=0,writes=0;
const items=['KEY00001','KEY00002','KEY00003'].map((key,i)=>({key,libraryID:1,isRegularItem:()=>true,getField:()=>`Paper ${i+1}`}));
let members=items.slice();
const lib={libraryID:1,libraryType:'user',name:'Library',getDataLoaded:()=>true},collection={key:'COLL0001',name:'Scope',loadDataType:async()=>{},getChildItems:()=>members};
const ctx=vm.createContext({TextEncoder,console,Map,Set,Ci:{},
 Cc:{'@mozilla.org/security/hash;1':{createInstance:()=>({SHA256:1,init(){this.h=crypto.createHash('sha256');},update(bytes){this.h.update(bytes);},finish(){return this.h.digest('latin1');}})}},
 Zotero:{version:'9.0.6',Prefs:{get:k=>prefs.get(k),set:(k,v)=>{writes++;prefs.set(k,v);}},Libraries:{get:id=>id===1?lib:null,getAll:()=>[lib]},Items:{async getAll(){reads++;return members;}},Collections:{getByLibraryAndKey:(id,key)=>id===1&&key===collection.key?collection:null,async loadAll(){},getByLibrary:()=>[collection]}}
});
for(const name of ['workbench.js','workbench-api.js'])vm.runInContext(fs.readFileSync(__dirname+'/'+name,'utf8'),ctx);
const api=ctx.PaperLoopWorkbenchAPI,board=ctx.PaperLoopWorkbench;board.controllers=controllers;api.token='a'.repeat(64);
let serial=0,checks=0;
async function call(body,status=200,headers={'X-PaperLoop-CLI-Token':api.token}) {const r=await api.request({headers,data:body});assert.equal(r[0],status,JSON.stringify(r));checks++;return JSON.parse(r[2]);}
const target={libraryID:1,collectionKey:'COLL0001'};
const list=()=>call({...target,action:'list'});
async function mutate(action,extra={},status=200){const s=await list();return call({...target,action,revision:s.revision,requestID:'request-'+String(++serial).padStart(16,'0'),...extra},status);}
(async()=>{
 await call({action:'status'},403,{});await call({action:'status'},403,{'X-PaperLoop-CLI-Token':api.token,Origin:'https://evil.invalid'});
 await call({action:'status'},403,{'X-PaperLoop-CLI-Token':api.token,'Sec-Fetch-Site':'none'});
 assert.equal((await call({action:'status'})).pluginVersion,'0.5.15');assert.equal((await call({action:'targets'})).libraries.length,1);
 await call({action:'list'},400);await call({...target,libraryID:2,action:'list'},404);
 await call({...target,collectionKey:'COLL0002',action:'list'},404);
 assert.equal((await list()).rows.length,3);assert.equal(writes,0,'reading must not persist');
 let r=await mutate('move',{itemKey:items[2].key,position:1});assert.equal(r.rows[0].itemKey,items[2].key);
 r=await mutate('move',{itemKey:items[2].key,direction:'down'});assert.equal(r.rows[1].itemKey,items[2].key);
 r=await mutate('gray',{itemKeys:[items[2].key,items[1].key]});assert.deepEqual(r.rows.map(r=>r.number),[1,null,null]);
 await mutate('move',{itemKey:items[2].key,position:1},409);
 const old=prefs.get('paperloop.workbench.v1.1.COLL0001');
 await mutate('restore',{itemKeys:[items[2].key,'MISSING1']},404);assert.equal(prefs.get('paperloop.workbench.v1.1.COLL0001'),old);
 await mutate('restore',{itemKeys:[items[2].key,items[2].key]},400);
 r=await mutate('restore',{itemKeys:items.map(i=>i.key)});assert.equal(r.rows.filter(r=>r.excluded).length,0);
 await mutate('reorder',{itemKeys:[items[0].key]},400);
 r=await mutate('reorder',{itemKeys:items.map(i=>i.key).reverse()});assert.deepEqual(r.rows.map(r=>r.itemKey),items.map(i=>i.key).reverse());
 await mutate('move',{itemKey:items[0].key,position:4},400);await mutate('move',{itemKey:items[0].key,position:1,direction:'up'},400);
 const snap=await list();const request={...target,action:'move',itemKey:items[0].key,position:1,revision:snap.revision,requestID:'exact-replay-request-1'};
 r=await call(request);const writeCount=writes;assert.equal((await call(request)).replayed,true);assert.equal(writes,writeCount);
 await call({...request,position:2},409);await mutate('gray',{itemKeys:[items[0].key],revision:snap.revision},409);
 r=await mutate('undo');assert.deepEqual(r.rows.map(r=>r.itemKey),items.map(i=>i.key).reverse());
 r=await mutate('gray',{itemKeys:[items[0].key]});
 const changed=board.load('paperloop.workbench.v1.1.COLL0001');changed.word={path:'fixture.docx',unknown:[]};board.save('paperloop.workbench.v1.1.COLL0001',changed);
 assert.equal((await list()).canUndo,false);await mutate('undo',{},409);
 await mutate('restore',{itemKeys:[items[0].key]});await mutate('undo');assert.equal((await list()).rows.find(r=>r.itemKey===items[0].key).excluded,true);
 controllers.set('fake',{pref:'paperloop.workbench.v1.1.COLL0001',busy:true});await mutate('restore',{itemKeys:[items[0].key]},409);controllers.clear();
 const beforeMember=await list();members=members.slice(0,2);await mutate('restore',{itemKeys:[items[0].key],revision:beforeMember.revision},409);
 members=items.slice();await call({...target,collectionKey:'library',action:'list'});assert.equal(reads,1);
 prefs.set('paperloop.workbench.v1.1.COLL0001','{broken');await call({...target,action:'list'},409);
 console.log(`CLI protocol checks passed: ${checks}; auth, atomic validation, order, gray/restore, revision, replay, undo, scopes`);
})().catch(e=>{console.error(e);process.exitCode=1;});
