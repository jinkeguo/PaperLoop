/* Local, collection-scoped reading order. Never edits items or Word files. */
var PaperLoopWorkbench = {
 t(zh,en){return Zotero.Prefs?.get?.('paperloop.language')==='en'?en:zh;},
 windows: new Map(), panels: new Map(), controllers: new Map(),
 register() { Zotero.PaperLoopWorkbench=this; for(const win of Zotero.getMainWindows?.()||[])this.attach(win); },
 unregister() { for(const win of [...this.windows.keys()])this.detach(win);delete Zotero.PaperLoopWorkbench; },
 attach(win) {
  if(this.windows.has(win))return;
  const popup=win.document.getElementById('menu_ToolsPopup');if(!popup)return;
  const node=win.document.createXULElement('menuitem');node.setAttribute('label',this.t('PaperLoop 文献编排','PaperLoop · Reading order'));
  node.addEventListener('command',()=>{try{this.open(win);}catch(e){win.alert(this.t('无法打开文献编排：','Unable to open reading order. ')+e.message);}});popup.appendChild(node);this.windows.set(win,node);
  try{const controller=new PaperLoopWorkbenchInline(this,win);this.controllers.set(win,controller);this.panels.set(win,controller.root);}catch(e){Zotero.logError(e);}
 },
 detach(win){this.controllers.get(win)?.dispose();this.controllers.delete(win);this.windows.get(win)?.remove();this.windows.delete(win);this.panels.delete(win);},
 identity(item){return item.libraryID+':'+item.key;},
 load(key){const raw=Zotero.Prefs.get(key);if(!raw)return {rows:[],word:null};const value=JSON.parse(raw);if(!Array.isArray(value.rows))throw new Error(this.t('编排数据无法读取，未覆盖原记录','Cannot read the saved order. Original kept.'));return value;},
 save(key,state){Zotero.Prefs.set(key,JSON.stringify(state));},
 move(rows,id,before){const i=rows.findIndex(r=>r.id===id);if(i<0||id===before)return;const [row]=rows.splice(i,1);const at=rows.findIndex(r=>r.id===before);rows.splice(at<0?rows.length:at,0,row);},
 parseXML(xml,Parser) {
  if(/<!DOCTYPE/i.test(xml))throw new Error(this.t('Word XML 包含不支持的文档类型声明','Unsupported Word XML declaration'));
  const doc=new Parser().parseFromString(xml,'application/xml'),ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  if(doc.getElementsByTagName('parsererror').length||!doc.getElementsByTagNameNS(ns,'body').length)throw new Error(this.t('Word 正文 XML 无效','Invalid Word document XML'));
  const citations=[],stack=[];
  const consume=text=>{
   if(!/\bZOTERO_ITEM\s+CSL_CITATION\b/.test(text))return;
   const start=text.indexOf('{'),end=text.lastIndexOf('}');let data;
   try{data=JSON.parse(text.slice(start,end+1));}catch(_){throw new Error(this.t('有引文字段损坏，未更新原编排','Broken citation fields. Order unchanged.'));}
   if(!Array.isArray(data.citationItems)||!data.citationItems.length)throw new Error(this.t('引文字段缺少文献数据','Citation data missing'));
   for(const item of data.citationItems){const uris=item.uris||item.uri||[];citations.push({uris:Array.isArray(uris)?uris:[uris],title:String(item.itemData?.title||this.t('未匹配文献','Unmatched paper'))});}
  };
  const visit=node=>{
   if(node.nodeType!==1)return;
   if(node.namespaceURI===ns){
    const name=node.localName;
    if(['del','moveFrom','txbxContent'].includes(name))return;
    if(name==='fldSimple'){consume(node.getAttributeNS(ns,'instr')||'');return;}
    if(name==='fldChar'){
     const type=node.getAttributeNS(ns,'fldCharType');
     if(type==='begin')stack.push({text:'',instruction:true});
     else if(type==='separate'&&stack.length)stack[stack.length-1].instruction=false;
     else if(type==='end'&&stack.length)consume(stack.pop().text);
    }
    if(name==='instrText'&&stack.at(-1)?.instruction)stack.at(-1).text+=node.textContent;
   }
   for(const child of node.children)visit(child);
  };
  visit(doc.getElementsByTagNameNS(ns,'body')[0]);
  if(stack.some(x=>/ZOTERO_ITEM/.test(x.text)))throw new Error(this.t('Word 引文字段未闭合','Incomplete Word citation'));
  if(!citations.length)throw new Error(this.t('正文中未找到有效 Zotero 引文；原编排保留。请确认已保存 Word，且未解除引文链接。','No active Zotero citations found. Save the document and check the citation links.'));
  return citations;
 },
 readDocx(path,win) {
  const file=Zotero.File.pathToFile(path),zip=Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
  try{
   zip.open(file);if(!zip.hasEntry('word/document.xml'))throw new Error(this.t('不是有效的 DOCX 文件','Invalid Word document'));
   if(zip.getEntry('word/document.xml').realSize>20*1024*1024)throw new Error(this.t('Word 正文过大，暂不读取','Word document too large'));
   const input=zip.getInputStream('word/document.xml'),reader=Cc['@mozilla.org/intl/converter-input-stream;1'].createInstance(Ci.nsIConverterInputStream);
   let xml='';try{reader.init(input,'UTF-8',0,0);const part={};while(reader.readString(65536,part))xml+=part.value;}finally{reader.close();}
   return this.parseXML(xml,win.DOMParser);
  }finally{try{zip.close();}catch(_){}}
 },
 async resolve(citations,libraryID){
  const found=[],unknown=[],seen=new Set(),unmatched=new Set();let occurrence=0;
  for(const citation of citations){
   let item=null;
   for(const uri of citation.uris){
    if(typeof uri!=='string'||!/^https?:\/\/zotero\.org\/(users\/(?:local\/)?[^/]+|groups\/\d+)\/items\/[A-Z0-9]{8}$/.test(uri))continue;
    const candidate=await Zotero.URI.getURIItem(uri);
    if(candidate&&!candidate.deleted&&candidate.isRegularItem()&&candidate.libraryID===libraryID){item=candidate;break;}
   }
   if(!item){const signature=JSON.stringify(citation.uris);if(!unmatched.has(signature)){unmatched.add(signature);occurrence++;unknown.push(citation.title);}continue;}
   const id=this.identity(item);if(seen.has(id)){found.find(r=>r.id===id).count++;continue;}seen.add(id);
   found.push({id,libraryID:item.libraryID,key:item.key,title:item.getField('title'),citation:++occurrence,count:1});
  }
  return {found,unknown};
 },
 merge(state,result,path){
  const rows=state.rows.map(r=>({...r,citation:null,count:0}));
  for(const entry of result.found){const row=rows.find(r=>r.id===entry.id);if(row)Object.assign(row,entry);else rows.push({...entry,excluded:false});}
  const active=rows.filter(r=>!r.excluded);active.sort((a,b)=>(a.citation??Infinity)-(b.citation??Infinity));
  return {rows:[...active,...rows.filter(r=>r.excluded)],word:{path,at:new Date().toISOString(),unknown:result.unknown}};
 },
 open(win){const controller=this.controllers.get(win);if(controller){controller.enabled=true;controller.applyVisibility();controller.sync(true).then(()=>controller.list.focus()).catch(e=>controller.error(e));}},
 detachPanel(win){const controller=this.controllers.get(win);if(controller){controller.enabled=false;controller.applyVisibility();}}
};
