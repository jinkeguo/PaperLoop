/* Register the supplied CNKI files as a fallback for this extension only.
 * Zotero 10's retired-ID list can remove the community file on a catalog
 * refresh. Do not modify the user's directory, the upstream engine, the
 * translator sources or Zotero's catalog / sync hash. */
(() => {
 'use strict';
 const providers=Zotero.Translators;
 const web='5c95b67b-41c5-4f55-b71a-48d5d7183063';
 const files=new Map([
  [web,{file:'CNKI.js',updated:'2026-05-06 05:49:57',hash:'12531c118225b7e8f3fcd6019425f89cb3896381d60fe63598c88c1b605f0180'}],
  ['7b6b135a-ed39-4d90-8e38-65516671c5bc',{file:'CNKI Refer.js',updated:'2025-03-24 05:24:12',hash:'32af8affe5d62403dceac2061ec4767ad23d612c438ab0e82be96eb9c6377561'}]
 ]);
 async function bundled(id){
  const f=files.get(id);
  if(!f.cached)f.cached=(async()=>{
   const url=chrome.runtime.getURL('paperloop-translators/'+f.file);
   const response=await fetch(url);
   if(!response.ok)throw Error('Missing bundled '+f.file);
   const bytes=await response.arrayBuffer();
   const digest=await crypto.subtle.digest('SHA-256',bytes);
   if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')!==f.hash)throw Error('Unexpected bundled '+f.file);
   const code=new TextDecoder().decode(bytes);
   const meta=Zotero.Repo.getCodeMetadata(code,f.file);
   if(meta.translatorID!==id||meta.lastUpdated!==f.updated)throw Error('Invalid bundled '+f.file);
   return new Zotero.Translator({...meta,code,cacheCode:true});
  })().catch(error=>{f.cached=null;throw error;});
  return f.cached;
 }
 const get=providers.get.bind(providers),getCode=providers.getCodeForTranslator.bind(providers);
 const webFor=providers.getWebTranslatorsForLocation.bind(providers);
 async function preferred(id){
  const current=await providers.getWithoutCode(id);
  if(current&&current.lastUpdated>=files.get(id).updated){
   try{
    const code=await getCode(current),meta=Zotero.Repo.getCodeMetadata(code,current.label);
    if(meta.translatorID===id&&meta.lastUpdated>=current.lastUpdated)return current;
   }catch(_){ /* The catalog may have changed during the read. */ }
  }
  return bundled(id);
 }
 providers.get=async function(id,...args){
  return files.has(id)?preferred(id):get(id,...args);
 };
 providers.getCodeForTranslator=async function(translator,...args){
  const id=translator?.translatorID;
  if(files.has(id))return (await preferred(id)).code;
  return getCode(translator,...args);
 };
 providers.getWebTranslatorsForLocation=async function(uri,root,callback){
  const result=await webFor(uri,root,callback);
  if(root&&uri!==root&&!callback)return result;
  let url;
  try{url=new URL(uri);}catch(_){return result;}
  if(!/^https?:$/.test(url.protocol)||!/(^|\.)cnki\.net$/i.test(url.hostname)
    ||!/^\/kcms2?\/(?:article\/abstract|detail\/detail\.aspx)\/?$/i.test(url.pathname))return result;
  try{
   const translator=await preferred(web);
   const [list,proxies]=result,rows=[];
   for(let i=0;i<list.length;i++)if(list[i].translatorID!==web)rows.push({t:list[i],p:proxies[i]});
   rows.push({t:translator,p:null});
   rows.sort((a,b)=>a.t.priority-b.t.priority);
   return [rows.map(row=>row.t),rows.map(row=>row.p)];
  }catch(error){Zotero.logError(error);return result;}
 };
})();
