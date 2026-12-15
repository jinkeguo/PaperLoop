/* Only publisher article pages are valid collection jobs. Canonicalize before opening a tab. */
var PaperLoopAgentURL = {
 parse(input) {
  if (typeof input !== 'string' || input.length > 4096 || !/^https:\/\//i.test(input)
      || /[\x00-\x20\\\x7f]/.test(input)) return null;
  let u;
  try { u = new URL(input); } catch (_) { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
  const host = u.hostname;
  if (host === 'pubs.acs.org') {
   // ACS Publications (Silverchair) has both issue and online-first permalinks.
   // The final numeric field identifies the article. Preserve its journal and
   // citation path so unrelated article-PDF routes cannot satisfy the job.
   const m = /^\/([a-z][a-z0-9]{2,13})\/article\/((?:\d{1,5}\/[a-z\d-]{1,10}\/[a-z\d-]{1,16})|doi\/(10\.1021\/[a-z0-9][a-z0-9.-]{2,95}))\/(\d{4,14})(?:\/[a-z0-9_-]{1,200})?\/?$/i.exec(u.pathname);
   if (!m) return null;
   const journal=m[1].toLowerCase(), citation=m[2].toLowerCase(), expected=m[3]?.toLowerCase();
   return {site:'acs',key:'acs:'+journal+':'+m[4],url:u.origin+u.pathname,
    acsPDFPrefix:'/'+journal+'/article-pdf/'+citation+'/',acsDOI:expected};
  }
  if (host === 'arxiv.org') {
   const m = /^\/abs\/(\d{2}(?:0[1-9]|1[0-2])\.\d{4,5}(?:v[1-9]\d*)?)\/?$/.exec(u.pathname);
   return m ? {site:'arxiv',key:'arxiv:'+m[1],url:'https://arxiv.org/abs/'+m[1]} : null;
  }
  if (['www.sciencedirect.com','sciencedirect.com'].includes(host)) {
   const m = /^\/science\/article\/(abs\/)?pii\/([A-Za-z0-9]{8,32})\/?$/i.exec(u.pathname);
   if (!m) return null;
   return {site:'sciencedirect',key:'sd:'+m[2].toUpperCase(),url:u.origin+'/science/article/pii/'+m[2]};
  }
  if (!['kns.cnki.net','kns8.cnki.net'].includes(host)
      || !/^\/kcms2?\/(?:article\/abstract|detail\/detail\.aspx)\/?$/i.test(u.pathname)) return null;
  const fields = new Map();
  for (const [k,v] of u.searchParams) {
   const name=k.toLowerCase();
   if (!['v','dbcode','dbname','filename','uniplatform','language'].includes(name)) continue;
   if (fields.has(name)) return null;
   fields.set(name,v);
  }
  const id=fields.get('filename'), db=fields.get('dbname'), code=fields.get('dbcode'), v=fields.get('v');
  const valid=s=>typeof s==='string' && /^[A-Za-z0-9_-]{1,90}$/.test(s);
  if (v && !/^[A-Za-z0-9_+\/=-]{6,3000}$/.test(v.replace(/ /g,'+'))) return null;
  if ((id || db || code) && !(valid(id) && (valid(db) || valid(code)) && (!db || valid(db)) && (!code || valid(code)))) return null;
  if (!id && !v) return null;
  const key=id ? 'cnki:'+String(db||code).toUpperCase()+':'+id.toUpperCase() : 'cnki:v:'+v.replace(/ /g,'+');
  // Retain signed article identifiers exactly, never forward unrelated redirect/login parameters.
  const query=u.search.slice(1).split('&').filter(part=>{
   const parts=part.split('='), name=parts.shift().toLowerCase();
   return ['v','filename','dbname','dbcode'].includes(name) ||
    (['uniplatform','language'].includes(name) && valid(parts.join('=')));
  }).join('&');
  if (!/(?:^|&)(?:v|filename)=/i.test(query) || [...u.searchParams.keys()].some(k=>!u.search.slice(1).split('&').some(p=>p.split('=')[0]===k))) return null;
  return {site:'cnki',key,url:u.origin+u.pathname+'?'+query};
 }
};
if (typeof module==='object' && module.exports) module.exports=PaperLoopAgentURL;
