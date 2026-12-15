'use strict';
// Production runner, page translator and ItemSaver with a controlled local
// Connector, PDF transport and available tabs. No browser account or live site.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = name => fs.readFileSync(__dirname + '/' + name, 'utf8');
const page = 'https://www.sciencedirect.com/science/article/pii/S0957417424010339';
const arxiv = 'https://arxiv.org/abs/1706.03762';
const cnki = 'https://kns.cnki.net/kcms2/article/abstract?v=encryptedPublicIdentifier';
const pdf = page + '/pdfft?download=true';
const doi = '10.1016/j.eswa.2024.123456';
const key = 'ITEM0001';
const ticket = 'ab'.repeat(16);
function setup(options = {}) {
	const calls = [], documents = new Map(), events = new Set(), saved = [], links = options.links || new Map();
	const url = options.url || page;
	const tab = {id:1, windowId:1, status:'complete', active:true, url, title:options.title || 'Study'};
	if (options.frozen) tab.frozen = true;
	if (options.discarded) tab.discarded = true;
	const job = {id:'job', url, targetID:'C9', libraryID:1, ...options.job};
	const doc = {location:{href:url}, readyState:'complete', contentType:'text/html', title:tab.title,
		body:{innerText:options.text || 'Abstract'}, querySelector:selector => options.primary && selector.startsWith('.citation-doi') ? {href:'https://doi.org/'+options.primary} : null,
		querySelectorAll:()=>(options.linksOnPage || (options.viewPDF ? [{href:options.viewPDF}] : []))
			.map(a=>({innerText:'Download PDF',hasAttribute:()=>false,getAttribute:()=>null,
				getClientRects:()=>[{}],...a}))};
	const old = {status:'existing', itemKey:key, libraryID:1, noteKey:'NOTE0001', hasPDF:!!options.hasPDF,
		filesEditable:options.files !== false, doi:options.oldDOI || ''};
	const utilities = {
		cleanDOI:s => String(s).toLowerCase(), randomString:n=>require('node:crypto').randomBytes(n).toString('hex').slice(0,n),
		deepCopy:obj=>JSON.parse(JSON.stringify(obj)), Connector:{arrayBufferToBase64:v=>Buffer.from(v).toString('base64')}
	};
	const connector = {
		ping:async()=>calls.push('ping'), getPref:name=>name==='downloadAssociatedFiles' && !options.disabled,
		async callMethod(opts,data) {
			const action = opts.method || opts;
			calls.push(action);
			if (action === 'paperloop/resolve') {
				if(options.offline) throw Object.assign(new Error('sensitive server error'), {status:0});
				return {libraryID:1, sessionResolution:true, items:data.items.map(item => ({
					id:item.id, ...((data.sessionID && saved.length) || options.existingDOI ? old : {status:'new'})
				}))};
			}
			if (action === 'paperloop/state') return options.missing ? {status:'missing'} : old;
			if (action === 'paperloop/append-note') { assert.equal(data.note, ''); return old; }
			if (action === 'paperloop/agent-create') {
				assert.deepEqual(Object.keys(data).sort(), ['createTicket','items','sessionID','uri']);
				assert.equal(data.createTicket,ticket);
				assert.match(data.sessionID,/^[A-Za-z0-9]{24}$/);
				assert.equal(data.uri,options.canonical || url);
				assert.equal(data.items.length,1);
				const item = data.items[0];
				assert.match(item.id,/^[A-Za-z0-9]{8}$/);
				assert.equal(item.url,data.uri);
				assert.equal(item.attachments.length,0);
				assert.equal(item.creators[0].lastName,'Li');
				assert.equal(item.tags[0].tag,'Research');
				assert.equal(item.publicationTitle,'Example Journal');
				assert.deepEqual(Object.keys(item).sort(), ['DOI','attachments','creators','id','itemType','publicationTitle','tags','title','url']);
				assert.ok(!JSON.stringify(item).includes('sensitive'));
				if (options.createFails) throw Object.assign(new Error('sensitive create error'),{status:0});
				saved.push(...data.items); return {ok:true};
			}
			if (action === 'getSelectedCollection') return {filesEditable:true};
			if (action === 'paperloop/add-pdf') {
				assert.equal(data.itemKey,key);
				assert.equal(data.url,options.canonical || url);
				assert.ok(Buffer.from(data.base64,'base64').toString().startsWith('%PDF-'));
				return {hasPDF:true,itemKey:key};
			}
			throw new Error('unexpected ' + action);
		}
	};
	const win = {scrollX:0,scrollY:0,getComputedStyle:n=>({visibility:'visible',display:'block',opacity:n.opacity||'1'})}; win.top = win;
	if(options.widget)doc.createTreeWalker=()=>{
		const nodes=options.widget.map(({bottom,opacity})=>({nodeValue:'拖动下方拼图完成验证',
			parentElement:{tagName:'DIV',parentElement:{opacity},getBoundingClientRect:()=>({bottom,right:200,width:180,height:20})}}));
		return {nextNode(){return this.currentNode=nodes.shift();}};
	};
	const content = vm.createContext({window:win, document:doc, URL, setTimeout, clearTimeout, Zotero:{
		debug(){}, logError(){}, Utilities:utilities, Connector:connector, isManifestV3:true,
		ItemFields:{getID:name=>['DOI','title','url','publicationTitle'].includes(name)},
		API:{createItem(){calls.push('cloud'); throw new Error('cloud');}},
		Translate:{ItemSaver:function(){}}, Messaging:{sendMessage:async()=>{}}, Promise:{delay:async()=>{}}
	}});
	for (const name of ['translateWeb.js','itemSaver.js','inject/pageSaving.js']) vm.runInContext(read(name),content,{filename:name});
	const saving = content.Zotero.PageSaving;
	if (options.doiTranslator) {
		doc.implementation={createHTMLDocument:()=>({documentElement:{},body:{}})};
		content.Zotero.Translators={get:async translatorID=>({translatorID})};
		content.Zotero.VirtualOffscreenTranslate={create:async()=>({
			setDocument(d){assert.equal(d.location.href,'https://doi.org/'+options.primary);assert.equal(d.cookie,undefined);},
			setHandler(){},setTranslator(t){assert.equal(t.translatorID,'c159dcfe-8a53-4301-a499-30f6549c340d');},
			translate(){calls.push('verified-primary');return [{itemType:'journalArticle',title:'Study',DOI:options.doiTranslator,creators:[{lastName:'Li',creatorType:'author'}],tags:[{tag:'Research'}],publicationTitle:'Example Journal'}];}
		})};
	}
	saving.paperLoopDetect = async () => {
		calls.push('detect');
		saving.translators = [{itemType:options.detectType || 'journalArticle', label:'Specific'}, {itemType:'journalArticle', label:'Embedded'}];
		return {status:options.noTranslator ? 'unrecognized' : 'ready'};
	};
	saving._initTranslate = async () => ({setHandler(name,fn){this[name]=fn;},setTranslator(t){this.t=t;},
		async translate() {
			calls.push(this.t.label);
			if (options.emptySpecific && this.t.label==='Specific') return [];
			if (options.fallback && this.t.label==='Specific') throw new Error('specific not available');
			if (options.select) this.select({}, {1:'first'}, selected=>assert.equal(selected,false));
			const item = {title:'Study', itemType:options.type || 'journalArticle', DOI:options.noDOI?'':options.extractedDOI||doi, url,
				id:'sensitive', publicationTitle:'Example Journal', notes:['sensitive'],cookie:'sensitive',proxy:'sensitive',
				creators:[{creatorType:'author',lastName:'Li',payload:'sensitive'}],
				tags:[{tag:'Research',payload:'sensitive'}],relations:{data:'sensitive'},
				attachments:[{mimeType:'application/pdf',url:options.pdf === undefined ? pdf : options.pdf},
					{mimeType:'application/caj',url:'https://example.invalid/a.caj'}]};
			return options.multiple ? [item,item] : [item];
		}
	});
	if (options.link) links.set(url,{libraryID:1,itemKey:options.link});
	documents.set(1, tab);
	if (options.create) tab.incognito = true;
	const updates = new Set();
	const browser = {tabs:{
		onUpdated:{addListener:f=>updates.add(f),removeListener:f=>updates.delete(f)},
		reload:async id=>{
			calls.push('reload'+id);
			assert.equal(id,3);
			if (options.reloadError) throw Error('tab disappeared');
			if (options.cold) content.Zotero.initDeferred = {promise:new Promise(resolve => {
				setTimeout(() => {calls.push('init'); content.Zotero.initialized=true;resolve();}, 15);
			})};
			if (options.reloadGate) documents.get(id).url='https://kns.cnki.net/verify/home';
			for (const fn of updates) fn(id,{status:'complete'});
		},
		query:async filter=>filter.url ? options.viewers||[] : [tab,{id:2,windowId:3,url:'https://example.invalid/'}],
		create:async params=>{
			if (params.openerTabId) {
				calls.push('view');
				assert.equal(params.openerTabId,1);assert.equal(params.active,false);assert.equal(params.windowId,1);
				assert.equal(params.url,options.entry);
				const opened = {...tab,id:4,active:false,url:options.viewerURL,...options.opened};
				documents.set(4,opened);
				return opened;
			}
			calls.push('create'); assert.equal(params.active,false);assert.equal(params.windowId,options.create?3:1);
			assert.equal(params.url,options.canonical||url);
			const created = {...tab,id:3,windowId:params.windowId,active:false,incognito:false,discarded:false,frozen:false,url:params.url};
			if (options.touched) created.pinned = true;
			documents.set(3,created);
			return created;
		},
		get:async id=>({...documents.get(id),...(options.redirect ? {url:options.redirect} : {}),
			...(id===4&&options.transit?.length?{url:options.transit.shift()}:{})}),
		remove:async id=>calls.push('close'+id),
		onActivated:{addListener:f=>events.add(f),removeListener:f=>events.delete(f)}
	}};
	const worker = vm.createContext({URL, setTimeout,clearTimeout,AbortController,TextDecoder,TextEncoder, crypto:require('node:crypto').webcrypto,
		browser, chrome:{scripting:{executeScript:async ({target,func,args})=>{
			assert.deepEqual(Array.from(target.frameIds),[0]);
			if (args[0]==='prepare' && options.freshError) {
				calls.push('prepare'+target.tabId);
				if (options.alwaysFails || !calls.includes('reload3')) return [{frameId:0,result:{reason:options.freshError}}];
			}
			if(options.detachedPrepare && target.tabId===1 && args[0]==='prepare')throw Error('missing content script');
			if(options.detachedCommit && args[0]==='commit')return [{frameId:0,result:{reason:'TAB_UNAVAILABLE'}}];
			if(options.partialTab && target.tabId===1 && args[0]==='prepare')return [{frameId:0,result:{reason:'UNSUPPORTED_ITEM'}}];
			const result=await vm.runInContext('('+func.toString()+')',content)(...args);
			return [{frameId:0,result}];
		}}},
		Zotero:{Utilities:utilities, Connector:connector, Promise:{delay:async()=>{}},BotBypass:new Proxy({}, {get(){calls.push('bypass');throw Error('bypass');}}),
			Connector_Browser:{getAllCookies:async(input,tabId)=>{calls.push('browser-tab-'+tabId);return [];}},
			HTTP:{request:async(method,target,opts)=>{
				assert.equal(method,'GET');assert.equal(opts.maxBackoff,0);
				assert.ok(opts.referrer);assert.equal(typeof opts.validatePDF,'function');
				if(options.expectedPDF)assert.equal(target,options.expectedPDF);
				return opts.validatePDF(await worker.fetch(target,{credentials:'include'}));
			}}},
		PaperLoopAgentBrowser:{
			withSaveLock:(_tab,run)=>run(), ensure:async current=>{
				if(options.changedDuringEnsure && current.id===1)documents.set(1,{...tab,url:page+'-other'});
				if(options.detachedError && current.id===1)throw Error('extension reloaded');
				return !(options.detachedAll || options.detached && current.id===1);
			}, documentKey:current=>current.url,
			targets:async()=>[{targetID:'C9',libraryID:1}],
			readLink:async k=>links.get(k), writeLink:async(k,v)=>links.set(k,v),
			snapshot:async()=>calls.push('snapshot')
		},
		fetch:async (target,init)=>{
			calls.push('pdf');
			assert.equal(init.credentials,'include');
			assert.equal(init.headers,undefined);
			const response = new Response(options.pdfBody || '%PDF-1.7\nfixture\n%%EOF\n',{status:options.status || 200,
				headers:{'content-type':options.html?'text/html':'application/pdf',
					...(options.length ? {'content-length':String(options.length)} : {})}});
			Object.defineProperty(response,'url',{value:options.finalURL || target});
			return response;
		}
	});
	for (const name of ['paperloop-agent-url.js','itemSaver_background.js','paperloop-agent-runner.js']) vm.runInContext(read(name), worker, {filename:name});
	const run = () => worker.PaperLoopRunAgentJob(job, async()=>{
		calls.push('authorize');
		if (options.navigation) doc.location.href=page+'-other';
		if (options.activate) events.forEach(fn=>fn({tabId:3}));
		return options.revoke ? false : ('ticket' in options ? options.ticket : ticket);
	});
	return {run, calls, saved, links, events, updates};
}
(async()=>{
	let checks = 0;
	async function scenario(opts, expected, reason) {
		const f = setup(opts), actual = await f.run();
		assert.equal(actual.state,expected,JSON.stringify({opts,actual,calls:f.calls}));
		if (reason) assert.equal(actual.reason,reason);
		assert.ok(!f.calls.some(call=>['bypass','cloud','saveItems','updateSession'].includes(call)));
		assert.ok(!JSON.stringify(actual).includes(ticket));
		assert.equal(f.events.size,0);
		assert.equal(f.updates.size,0);
		if (opts.retried !== undefined) assert.equal(!!actual.retried,opts.retried);
		assert.ok(f.calls.filter(c=>c.startsWith('reload')).length<=1);
		assert.ok(f.calls.filter(c=>c==='authorize').length<=1);
		assert.ok(!JSON.stringify(actual).includes('http'));
		assert.ok(!JSON.stringify(actual).includes('sensitive'));
		if (['saved','metadata_only'].includes(expected)) assert.equal(actual.itemKey,key);
		checks++;
		return f;
	}
	let f=await scenario({fallback:true,job:{doi}},'saved');
	assert.deepEqual(f.calls.filter(s=>['Specific','Embedded','authorize','paperloop/agent-create','pdf'].includes(s)),['Specific','Embedded','authorize','paperloop/agent-create','pdf']);
	assert.equal(f.saved.length,1);assert.equal(f.saved[0].attachments.length,0);assert.equal(f.links.get(page).itemKey,key);
	assert.ok(!f.calls.some(s=>s.startsWith('close')));
	await f.run();assert.equal(f.saved.length,1,'association protects the second save');
	f=await scenario({url:cnki,noDOI:true,job:{previousItemKey:key},pdf:'https://kns.cnki.net/kcms2/article/download?v=abc'},'saved');
	assert.ok(f.calls.includes('paperloop/append-note'));assert.equal(f.saved.length,0);
	f=await scenario({url:cnki,noDOI:true,pdf:'https://kns.cnki.net/kcms2/article/download?v=abc'},'saved');
	assert.equal(f.saved.length,1);await f.run();assert.equal(f.saved.length,1);
	f=await scenario({url:arxiv,noDOI:true,pdf:''},'saved');
	assert.equal(f.saved.length,1);
	await scenario({url:arxiv+'v3',noDOI:true,pdf:'https://arxiv.org/pdf/1706.03762v3.pdf'},'saved');
	await scenario({url:arxiv,pdf:'',finalURL:'https://arxiv.org/pdf/1810.04805'},'metadata_only','PDF_FAILED');
	await scenario({url:arxiv,pdf:'',finalURL:'https://arxiv.org.evil.invalid/pdf/1706.03762'},'metadata_only','PDF_FAILED');
	await scenario({url:arxiv+'v1',pdf:'',finalURL:'https://arxiv.org/pdf/1706.03762v2'},'metadata_only','PDF_FAILED');
	await scenario({url:arxiv,pdf:'',finalURL:'https://arxiv.org/pdf/1706.03762?other=1'},'metadata_only','PDF_FAILED');
	const acs='https://pubs.acs.org/ascecg/article/14/49/23195/5478750/Network-Architecture';
	const main='https://pubs.acs.org/ascecg/article-pdf/14/49/23195/69336844/sc-2026-099794.pdf';
	const early='https://pubs.acs.org/aaemdr/article/doi/10.1021/acsaenm.6c01439/5474214/Article';
	const earlyPDF='https://pubs.acs.org/aaemdr/article-pdf/doi/10.1021/acsaenm.6c01439/69253463/em6c01439.pdf';
	const acsPaper={url:acs,extractedDOI:'10.1021/acssuschemeng.6c09979',pdf:main};
	await scenario({...acsPaper,expectedPDF:main},'saved');
	await scenario({...acsPaper,url:early,extractedDOI:'10.1021/acsaenm.6c01439',pdf:'',viewPDF:earlyPDF,expectedPDF:earlyPDF},'saved');
	await scenario({...acsPaper,url:early},'unrecognized','DOI_MISMATCH');
	await scenario({...acsPaper,noDOI:true},'unrecognized','DOI_MISMATCH');
	await scenario({...acsPaper,viewPDF:main,pdf:earlyPDF,expectedPDF:main},'saved');
	for (const wrong of [earlyPDF,main.replace('acs.org','acs.org.evil.invalid'),main.replace('23195','23196'),main.replace('ascecg','mamobx'),
		main.replace('article-pdf','article-supplement'),main.replace('.pdf','_si_001.pdf'),main+'?next=https://evil.invalid/']) {
		await scenario({...acsPaper,pdf:wrong},'metadata_only','NO_PDF_LINK');
	}
	await scenario({...acsPaper,finalURL:main.replace('69336844','69999999')},'metadata_only','PDF_FAILED');
	await scenario({...acsPaper,pdfBody:'%PDF-1.7\ntruncated'},'metadata_only','PDF_FAILED');
	const primary=acsPaper.extractedDOI;
	f=await scenario({...acsPaper,primary,emptySpecific:true},'saved');
	assert.ok(f.calls.includes('Embedded'));
	f=await scenario({...acsPaper,primary,detectType:'multiple',job:{doi:primary}},'saved');
	assert.ok(!f.calls.includes('Specific'));
	f=await scenario({...acsPaper,primary,noTranslator:true,doiTranslator:primary,viewPDF:main},'saved');
	assert.equal(f.calls.filter(c=>c==='verified-primary').length,1);
	await scenario({...acsPaper,primary,noTranslator:true,doiTranslator:'10.1021/other'},'unrecognized','NO_TRANSLATOR');
	f=await scenario({...acsPaper,primary,job:{doi:'10.1021/other'}},'unrecognized','DOI_MISMATCH');
	assert.ok(!f.calls.includes('authorize')&&!f.calls.includes('create'));
	f=await scenario({...acsPaper,primary,partialTab:true},'saved');
	assert.equal(f.calls.filter(c=>c==='create').length,1);
	assert.equal(f.saved.length,1);
	f=await scenario({...acsPaper,primary,partialTab:true,job:{openPageOnly:true}},'unrecognized','UNSUPPORTED_ITEM');
	assert.ok(!f.calls.includes('create'));
	const order='https://bar.cnki.net/bar/download/order?id=Example_Encoded-Article%3D%3D';
	await scenario({url:cnki,noDOI:true,pdf:'',viewPDF:order,expectedPDF:order},'saved');
	for (const wrong of [order+'&redirect=https://evil.invalid',order.replace('/order','/pay'),order.replace('cnki.net','cnki.net.invalid'),order+'&id=other']){
		await scenario({url:cnki,noDOI:true,pdf:wrong},'metadata_only','NO_PDF_LINK');
	}
	await scenario({url:cnki,pdf:order,html:true,pdfBody:'登录后下载'},'login_required','LOGIN_REQUIRED');
	await scenario({url:cnki,pdf:order,finalURL:order+'changed'},'metadata_only','PDF_FAILED');
	const cnkiWidget={url:cnki,pdf:order,text:'文章标题 PDF下载 拖动下方拼图完成验证 安全验证'};
	await scenario({...cnkiWidget,widget:[{bottom:-999985,opacity:'0'}]},'saved');
	await scenario({...cnkiWidget,widget:[{bottom:200,opacity:'0'}]},'saved');
	f=await scenario({...cnkiWidget,widget:[{bottom:-999985},{bottom:210}]},'verification_required','VERIFICATION_REQUIRED');
	assert.ok(!f.calls.includes('authorize')&&!f.calls.includes('create'));
	await scenario({...cnkiWidget,widget:[{bottom:100}],title:'安全验证 - 中国知网'},'verification_required','VERIFICATION_REQUIRED');
	const longURL=cnki+'a'.repeat(1800);
	f=await scenario({url:longURL,noDOI:true,pdf:''},'metadata_only','NO_PDF_LINK');
	assert.ok(Array.from(f.links.keys()).every(name=>/^agent-v1:[a-f0-9]{64}$/.test(name)));
	const first=f.links;
	f=await scenario({url:longURL.replace('kns.','kns8.'),noDOI:true,pdf:'',links:first},'metadata_only','NO_PDF_LINK');
	assert.equal(f.saved.length,0);
	f=await scenario({url:longURL+'b',noDOI:true,pdf:'',links:first},'metadata_only','NO_PDF_LINK');
	assert.equal(f.saved.length,1);
	f=await scenario({url:page+'?tracking=sensitive',canonical:page},'saved');
	assert.ok(!Array.from(f.links.keys()).some(name=>name.includes('sensitive')));
	f=await scenario({url:page.replace('/article/','/article/abs/'),canonical:page,links:f.links},'saved');
	assert.equal(f.saved.length,0);
	const asset='https://pdf.sciencedirectassets.com/1234/1-s2.0-S0957417424010339/main.pdf?token=sensitive';
	const viewPDF=page+'/pdfft?publisher=example';
	f=await scenario({job:{openPageOnly:true},viewPDF,expectedPDF:viewPDF},'saved');
	assert.ok(f.calls.includes('browser-tab-1')&&!f.calls.includes('create'));
	f=await scenario({job:{openPageOnly:true},create:true},'failed','PAGE_NOT_OPEN');
	assert.ok(!f.calls.includes('create')&&!f.calls.includes('authorize')&&!f.saved.length);
	const viewer={windowId:1,status:'complete',url:asset};
	f=await scenario({viewers:[viewer],expectedPDF:asset},'saved');
	const entry=page+'/pdfft?isDTMRedir=true';
	const linksOnPage=[
		{href:entry.replace('S0957417424010339','S0957417424000002'),innerText:'View PDF'},
		{href:pdf,hidden:true,innerText:'View PDF'},
		{href:entry,innerText:'View\u00a0PDF'}];
	const nav={linksOnPage,entry,viewerURL:asset,expectedPDF:asset,pdf:''};
	f=await scenario({...nav,transit:['edge://newtab/','https://www.sciencedirect.com/redirect']},'saved');
	assert.equal(f.calls.filter(c=>c==='pdf').length,1);
	f=await scenario(nav,'saved');
	assert.deepEqual(f.calls.filter(s=>['view','pdf','close4'].includes(s)),['view','pdf','close4']);
	f=await scenario({...nav,job:{openPageOnly:true},expectedPDF:entry},'saved');
	assert.ok(!f.calls.includes('view'));
	f=await scenario({...nav,viewers:[viewer]},'saved');
	assert.ok(!f.calls.includes('view')&&!f.calls.includes('close4'));
	for(const old of ['&Expires=1000','&X-Amz-Date=20201001T000000Z&X-Amz-Expires=150']){
		f=await scenario({...nav,viewers:[{...viewer,url:asset+old}]},'saved');
		assert.ok(f.calls.includes('view'));
	}
	f=await scenario({...nav,opened:{active:true}},'saved');assert.ok(!f.calls.includes('close4'));
	f=await scenario({...nav,viewerURL:'https://login.elsevier.com/auth'},'login_required','LOGIN_REQUIRED');
	assert.ok(!f.calls.includes('pdf')&&!f.calls.includes('close4'));
	f=await scenario({...nav,opened:{title:'Just a moment'}},'verification_required','VERIFICATION_REQUIRED');
	assert.ok(!f.calls.includes('pdf')&&!f.calls.includes('close4'));
	f=await scenario({...nav,viewerURL:asset.replace('S0957417424010339','S0957417424000002')},'page_changed','PAGE_CHANGED');
	assert.ok(!f.calls.includes('pdf')&&!f.calls.includes('close4'));
	f=await scenario({...nav,opened:{incognito:true}},'page_changed','PAGE_CHANGED');
	assert.ok(!f.calls.includes('pdf'));
	f=await scenario({...nav,status:403},'access_denied','ACCESS_DENIED');
	assert.equal(f.calls.filter(s=>s==='pdf').length,1);assert.ok(!f.calls.includes('close4'));
	f=await scenario({...nav,link:key,hasPDF:true},'saved');assert.ok(!f.calls.includes('view'));
	f=await scenario({...nav,disabled:true},'metadata_only','DOWNLOAD_DISABLED');assert.ok(!f.calls.includes('view'));
	f=await scenario({viewers:[{...viewer,windowId:2},{...viewer,incognito:true},{...viewer,pendingUrl:page},
		{...viewer,url:asset.replace('S0957417424010339','S0957417424000002')}],expectedPDF:pdf},'saved');
	f=await scenario({viewPDF:'https://example.org/pdfft',expectedPDF:pdf},'saved');
	f=await scenario({finalURL:asset},'saved');
	assert.ok(f.calls.includes('paperloop/add-pdf'));
	f=await scenario({noDOI:true,link:key},'saved');assert.equal(f.saved.length,0);
	f=await scenario({existingDOI:true},'saved');assert.equal(f.saved.length,0);
	f=await scenario({hasPDF:true,link:key},'saved');assert.ok(!f.calls.includes('pdf'));
	f=await scenario({create:true},'saved');assert.ok(f.calls.includes('create')&&f.calls.includes('close3'));
	for(const freshError of ['UNSUPPORTED_ITEM','NO_TRANSLATOR','TAB_UNAVAILABLE','LOAD_TIMEOUT']) {
		f=await scenario({create:true,freshError,retried:true},'saved');
		assert.deepEqual(f.calls.filter(c=>/^(prepare|reload|authorize|create)/.test(c)),['create','prepare3','reload3','prepare3','authorize']);
		assert.equal(f.saved.length,1);
	}
	f=await scenario({create:true,freshError:'NO_TRANSLATOR',cold:true,retried:true},'saved');
	assert.deepEqual(f.calls.filter(c=>['init','detect','authorize'].includes(c)),['init','detect','authorize']);
	const fail={create:true,freshError:'NO_TRANSLATOR',alwaysFails:true};
	f=await scenario({...fail,retried:true},'unrecognized','NO_TRANSLATOR');
	assert.deepEqual(f.calls.filter(c=>/^(prepare|reload|authorize|create)/.test(c)),['create','prepare3','reload3','prepare3']);
	assert.equal(f.saved.length,0);
	f=await scenario({...fail,create:false,retried:true},'unrecognized','NO_TRANSLATOR');
	assert.deepEqual(f.calls.filter(c=>/^(prepare|reload|authorize|create)/.test(c)),['prepare1','create','prepare3']);
	await scenario({...fail,retried:true,reloadError:true},'failed','TAB_UNAVAILABLE');
	await scenario({...fail,retried:true,reloadGate:true},'verification_required','VERIFICATION_REQUIRED');
	await scenario({...fail,touched:true,retried:false},'unrecognized','NO_TRANSLATOR');
	for(const [freshError,state] of [['VERIFICATION_REQUIRED','verification_required'],['LOGIN_REQUIRED','login_required'],
		['DOI_MISMATCH','unrecognized'],['ACCESS_DENIED','access_denied'],['PAGE_CHANGED','page_changed']]) {
		f=await scenario({create:true,freshError,retried:false},state,freshError);
		assert.ok(!f.calls.includes('reload3')&&!f.calls.includes('authorize'));
	}
	f=await scenario({create:true,activate:true},'saved');assert.ok(!f.calls.includes('close3'));
	for (const fault of ['detached','detachedError','detachedPrepare','discarded','frozen']) {
		f=await scenario({[fault]:true,job:{previousItemKey:key}},'saved');
		assert.deepEqual(f.calls.filter(s=>['create','authorize','paperloop/append-note','pdf','close1','close3'].includes(s)),
			['create','authorize','paperloop/append-note','pdf','close3']);
		assert.equal(f.saved.length,0);
	}
	f=await scenario({detachedAll:true},'failed','TAB_UNAVAILABLE');
	assert.equal(f.calls.filter(s=>s==='create').length,1);assert.ok(!f.calls.includes('authorize'));
	f=await scenario({detached:true,job:{openPageOnly:true}},'failed','TAB_UNAVAILABLE');
	assert.ok(!f.calls.includes('create')&&!f.calls.includes('authorize'));
	f=await scenario({detached:true,title:'Sign in - ScienceDirect'},'login_required','LOGIN_REQUIRED');
	assert.ok(!f.calls.includes('create'));
	f=await scenario({detached:true,changedDuringEnsure:true},'page_changed','PAGE_CHANGED');
	assert.ok(!f.calls.includes('create'));
	f=await scenario({detachedCommit:true},'failed','TAB_UNAVAILABLE');
	assert.ok(!f.calls.includes('create')&&f.calls.includes('authorize'));
	for(const [opts,state,reason] of [
		[{url:'http://www.sciencedirect.com/science/article/pii/S0957417424010339'},'failed','INVALID_JOB'],
		[{url:'https://www.sciencedirect.com.evil.invalid/science/article/pii/S0957417424010339'},'failed','INVALID_JOB'],
		[{redirect:'https://login.example.org/auth'},'login_required','LOGIN_REQUIRED'],
		[{redirect:'https://kns.cnki.net/verify/home'},'verification_required','VERIFICATION_REQUIRED'],
		[{redirect:'https://www.sciencedirect.com/science/article/pii/S123456789'},'page_changed','PAGE_CHANGED'],
		[{title:'Sign in - ScienceDirect'},'login_required','LOGIN_REQUIRED'],
		[{text:'Verify you are human'},'verification_required','VERIFICATION_REQUIRED'],
		[{text:'Your institution does not have access'},'access_denied','ACCESS_DENIED'],
		[{title:'ScienceDirect',text:'There was a problem providing the content you requested\nPlease contact our support team',noTranslator:true},'access_denied','ACCESS_DENIED'],
		[{noTranslator:true},'unrecognized','NO_TRANSLATOR'],
		[{detectType:'multiple'},'unrecognized','UNSUPPORTED_ITEM'],
		[{type:'webpage'},'unrecognized','UNSUPPORTED_ITEM'],
		[{multiple:true},'unrecognized','UNSUPPORTED_ITEM'],
		[{select:true},'unrecognized','UNSUPPORTED_ITEM'],
		[{job:{doi:'10.1000/foo'}},'unrecognized','DOI_MISMATCH'],
		[{job:{doi},noDOI:true},'unrecognized','DOI_MISMATCH'],
		[{link:key,oldDOI:'10.1000/foo'},'failed','ITEM_CONFLICT'],
		[{link:key,job:{doi}},'failed','ITEM_CONFLICT'],
		[{link:key,missing:true},'failed','ITEM_CONFLICT'],
		[{link:key,job:{previousItemKey:'ITEM0002'}},'failed','ITEM_CONFLICT'],
		[{job:{targetID:'C10'}},'failed','TARGET_MISMATCH'],
		[{revoke:true},'failed','AUTHORIZATION_EXPIRED'],
		[{ticket:true},'failed','AUTHORIZATION_EXPIRED'],
		[{ticket:'wrong ticket'},'failed','AUTHORIZATION_EXPIRED'],
		[{ticket:undefined},'failed','AUTHORIZATION_EXPIRED'],
		[{createFails:true},'uncertain','SAVE_UNCONFIRMED'],
		[{navigation:true},'page_changed','PAGE_CHANGED'],
		[{offline:true},'uncertain','SAVE_UNCONFIRMED']
	]) {
		f=await scenario(opts,state,reason);assert.equal(f.saved.length,0);
		assert.ok(!f.calls.includes('pdf')&&!f.calls.includes('paperloop/append-note'));
	}
	for(const [opts,state,reason] of [
		[{disabled:true},'metadata_only','DOWNLOAD_DISABLED'],
		[{files:false},'metadata_only','FILES_NOT_EDITABLE'],
		[{pdf:''},'metadata_only','NO_PDF_LINK'],
		[{pdf:'https://evil.invalid/a.pdf'},'metadata_only','NO_PDF_LINK'],
		[{pdf:'http://127.0.0.1:23119/'},'metadata_only','NO_PDF_LINK'],
		[{pdf:pdf.replace('S0957417424010339','OTHER123456')},'metadata_only','NO_PDF_LINK'],
		[{pdf:asset.replace('S0957417424010339','OTHER123456')},'metadata_only','NO_PDF_LINK'],
		[{length:64*1024*1024+1},'metadata_only','PDF_TOO_LARGE'],
		[{pdfBody:'Not PDF'},'metadata_only','PDF_FAILED'],
		[{pdfBody:'<html><title>Sign in</title></html>'},'login_required','LOGIN_REQUIRED'],
		[{finalURL:'https://login.elsevier.com/auth'},'login_required','LOGIN_REQUIRED'],
		[{finalURL:'https://evil.invalid/stolen.pdf'},'metadata_only','PDF_FAILED'],
		[{html:true,pdfBody:'Please sign in'},'login_required','LOGIN_REQUIRED'],
		[{html:true,pdfBody:'Please verify you are human'},'verification_required','VERIFICATION_REQUIRED'],
		[{status:403},'access_denied','ACCESS_DENIED']
	]) {
		f=await scenario(opts,state,reason);assert.equal(f.saved.length,1);
		assert.ok(!f.calls.includes('paperloop/add-pdf'));assert.equal(f.links.get(page).itemKey,key);
		if (['NO_PDF_LINK','DOWNLOAD_DISABLED','FILES_NOT_EDITABLE'].includes(reason)) assert.ok(!f.calls.includes('pdf'));
	}
	console.log('Browser agent collection: '+checks+' controlled cases passed (no live accounts)');
})().catch(e=>{console.error(e);process.exitCode=1;});
