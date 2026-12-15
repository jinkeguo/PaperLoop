'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const prefs=new Map();
const scope=vm.createContext({Zotero:{Prefs:{get:key=>prefs.get(key),set:(key,value)=>prefs.set(key,value)}}});
for(const name of ['workbench.js','workbench-inline.js'])vm.runInContext(fs.readFileSync(__dirname+'/'+name,'utf8'),scope);
const items=['KEY00001','KEY00002'].map(key=>({key,libraryID:2,deleted:false,isRegularItem:()=>true,getField:()=>key}));
const collection={id:'C1',isCollection:()=>true,isLibrary:()=>false,ref:{key:'COLL0001',name:'Test',libraryID:2,getChildItems:()=>items}};
const other={...collection,id:'C2',ref:{...collection.ref,key:'COLL0002'}};
const library={id:'L2',isCollection:()=>false,isLibrary:()=>true,ref:{libraryID:2}};
const search={id:'S1',isCollection:()=>false,isLibrary:()=>false};
const pref='paperloop.workbench.v1.2.COLL0001';
const controller=Object.assign(Object.create(scope.PaperLoopWorkbenchInline.prototype),{
 board:scope.PaperLoopWorkbench,lang:'zh',search:{value:''},applyVisibility(){},render(){},
 pane:{itemsView:{collectionTreeRow:collection},getCollectionTreeRow:()=>collection}
});
assert.equal(controller.context().pref,pref,'legacy singular view and pane');
controller.pane.getCollectionTreeRow=()=>other;
assert.equal(controller.context(),null,'legacy view still switching');
const view={getSortedItems:()=>items};
Object.defineProperty(view,'collectionTreeRow',{get(){throw new Error('single-row getter is unsafe in the new API');}});
let selection;
controller.pane={itemsView:view,getCollectionTreeRows:()=>selection,getCollectionTreeRow:()=>assert.fail('legacy getter called')};
for(const [shown,selected] of [[[],[]],[[collection],[]],[[collection],[other]],[[collection],[collection,other]],[[collection,other],[collection]],[[collection,other],[collection,other]],[[search],[search]]]){
 view.collectionTreeRows=shown;selection=selected;
 assert.equal(controller.context(),null,'do not pick a scope from a transient, mixed or search view');
}
view.collectionTreeRows=selection=[library];
assert.equal(controller.context().pref,'paperloop.workbench.v1.2.library');
view.collectionTreeRows=selection=[collection];
assert.equal(controller.context().pref,pref,'new plural API uses the same preference');
(async()=>{
 await controller.sync(true);
 assert.equal(controller.visible.size,2);
 assert.equal(controller.items.size,2);
 const initial=prefs.get(pref);
 assert.equal(JSON.parse(initial).rows.length,2);
 view.getSortedItems=()=>items.slice(0,1);
 await controller.sync(true);
 assert.equal(controller.visible.size,1);
 assert.equal(prefs.get(pref),initial,'search must not remove saved rows');
 selection=[collection,other];
 assert.throws(()=>controller.persist({rows:[]}),/分类已切换/);
 await controller.sync(true);
 assert.equal(controller.pref,null);
 assert.equal(prefs.size,1);
 assert.equal(prefs.get(pref),initial,'multi-selection cannot replace an individual order');
 console.log('PaperLoop inline workbench legacy and multi-selection API tests passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
