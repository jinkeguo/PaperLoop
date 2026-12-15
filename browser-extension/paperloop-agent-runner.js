/* One authenticated collection job in a normal browser window. No external
 * messaging entry point: only the paired extension worker calls this function. */
(function () {
	'use strict';
	const states = Object.freeze({
		INVALID_JOB:'failed', TAB_UNAVAILABLE:'failed', PAGE_NOT_OPEN:'failed', LOAD_TIMEOUT:'failed',
		LOGIN_REQUIRED:'login_required', VERIFICATION_REQUIRED:'verification_required',
		ACCESS_DENIED:'access_denied', PAGE_CHANGED:'page_changed',
		NO_TRANSLATOR:'unrecognized', UNSUPPORTED_ITEM:'unrecognized', DOI_MISMATCH:'unrecognized',
		ITEM_CONFLICT:'failed', TARGET_MISMATCH:'failed', AUTHORIZATION_EXPIRED:'failed',
		ZOTERO_UNAVAILABLE:'failed', SAVE_UNCONFIRMED:'uncertain',
		NO_PDF_LINK:'metadata_only', DOWNLOAD_DISABLED:'metadata_only',
		FILES_NOT_EDITABLE:'metadata_only', PDF_FAILED:'metadata_only', PDF_TOO_LARGE:'metadata_only'
	});
	const validKey = value => typeof value === 'string' && /^[A-Z0-9]{8}$/.test(value);
	function outcome(reason, itemKey) {
		if (!Object.prototype.hasOwnProperty.call(states, reason)) reason = 'SAVE_UNCONFIRMED';
		return {state:states[reason], reason, ...(validKey(itemKey) ? {itemKey} : {})};
	}
	async function bounded(operation, millis, fallback) {
		let timer;
		try {
			return await Promise.race([operation, new Promise(resolve => {
				timer = setTimeout(() => resolve(fallback), millis);
			})]);
		}
		finally { clearTimeout(timer); }
	}
	function redirected(tab) {
		let url;
		try { url = new URL(tab.pendingUrl || tab.url); }
		catch (_) { return 'PAGE_CHANGED'; }
		const location = url.hostname + url.pathname;
		if (/[/.-](?:verify|captcha|challenge)(?:[./-]|$)/i.test(location)
				|| /^(安全验证|Just a moment|Attention required|Are you a robot)/i.test(tab.title || '')) return 'VERIFICATION_REQUIRED';
		if (/(?:^|[./-])(?:login|signin|sign-in|sso|auth|passport|identity|shibboleth)(?:[./-]|$)/i.test(location)
				|| /^(登录|机构登录|中国知网\s*[-–—|｜]\s*登录|Sign in|Log in)/i.test(tab.title || '')) return 'LOGIN_REQUIRED';
		if (/^(Access denied|Forbidden|拒绝访问|访问受限|403\b)/i.test(tab.title || '')) return 'ACCESS_DENIED';
		return 'PAGE_CHANGED';
	}
	function same(tab, article) {
		return !!tab && !tab.incognito && PaperLoopAgentURL.parse(tab.url)?.key === article.key
			&& (!tab.pendingUrl || PaperLoopAgentURL.parse(tab.pendingUrl)?.key === article.key);
	}
	// Legacy page links truncate long URLs. A digest of the full publisher
	// identifier avoids collisions and survives alternate article routes.
	async function associationKeys(documentKey, article) {
		const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(article.key));
		const alias = 'agent-v1:' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
		const write = article.url.length <= 1750 ? [article.url, alias] : [alias];
		const read = documentKey.length <= 1750 && !write.includes(documentKey) ? [documentKey, ...write] : write;
		return {read, write};
	}
	async function invoke(tab, operation, ...args) {
		// Only the isolated content-script world receives the one-use creation
		// ticket. The pairing key and active lease stay inside the worker.
		const results = await chrome.scripting.executeScript({
			target:{tabId:tab.id, frameIds:[0]},
			func:async (name, params) => {
				const saving = globalThis.Zotero?.PageSaving;
				if (!saving?.paperLoopPrepareAgent) return {reason:'TAB_UNAVAILABLE'};
				if (name === 'prepare') {
					// A ping is registered before the content script finishes loading
					// preferences and schema. Wait only when this document is cold.
					const zotero = globalThis.Zotero;
					if (!zotero.initialized && zotero.initDeferred?.promise) {
						let timer;
						try {
							const ready = await Promise.race([
								zotero.initDeferred.promise.then(() => true),
								new Promise(resolve => { timer = setTimeout(() => resolve(false), 2500); })
							]);
							if (!ready) return {reason:'TAB_UNAVAILABLE'};
						}
						finally { clearTimeout(timer); }
					}
					return saving.paperLoopPrepareAgent(...params);
				}
				if (name === 'commit') return saving.paperLoopCommitAgent(...params);
				return {reason:saving._paperLoopAgentBlock(params[0])};
			},
			args:[operation, args]
		});
		return results?.find(row => row.frameId === 0)?.result;
	}
	function pdfURL(value, article, initialURL) {
		if (typeof value !== 'string' || !value || value.length > 8192) return null;
		try {
			const u = new URL(value, article.url);
			if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
			if (article.site === 'arxiv') {
				const path = '/pdf/' + article.key.slice(6);
				if (u.hostname !== 'arxiv.org' || u.search || u.hash
						|| (u.pathname !== path && u.pathname !== path + '.pdf')) return null;
			}
			else if (article.site === 'acs') {
				if (u.hostname !== 'pubs.acs.org' || !u.pathname.toLowerCase().startsWith(article.acsPDFPrefix)
					|| !/^\d{4,16}\/[a-z0-9][a-z0-9_.-]{0,143}\.pdf$/i.test(u.pathname.slice(article.acsPDFPrefix.length))
					|| /(?:^|[_-])si[_-]\d+/i.test(u.pathname) || u.search || u.hash) return null;
				if (initialURL && u.pathname !== new URL(initialURL).pathname) return null;
			}
			else if (article.site === 'cnki') {
				if (u.hostname === 'bar.cnki.net') {
					if (u.pathname !== '/bar/download/order' || u.hash || [...u.searchParams].length !== 1
						|| !/^[a-z0-9+\/=_. -]{6,7600}$/i.test(u.searchParams.get('id')||'')) return null;
					return !initialURL || u.href===initialURL ? u.href : null;
				}
				if (!['kns.cnki.net','kns8.cnki.net','download.cnki.net','down.cnki.net'].includes(u.hostname)
						|| !/(?:\/download(?:\/|\.|$)|\/down\.aspx$|\.pdf$)/i.test(u.pathname)) return null;
				if (!article.key.startsWith('cnki:v:')) {
					for (const [field, value] of u.searchParams) {
						if (/^filename$/i.test(field) && value.toUpperCase() !== article.key.split(':').pop()) return null;
					}
				}
			}
			else if (['www.sciencedirect.com','sciencedirect.com'].includes(u.hostname)) {
				const match = /^\/science\/article\/(?:abs\/)?pii\/([A-Z0-9]+)(?:\/(?:pdf|pdfft|pdfex)\/?|\.pdf)$/i.exec(u.pathname);
				if (!match || 'sd:' + match[1].toUpperCase() !== article.key) return null;
			}
			else {
				const match = /\/1-s2\.0-([A-Z0-9]+)\/main\.pdf$/i.exec(u.pathname);
				if (u.hostname !== 'pdf.sciencedirectassets.com' || !match || 'sd:' + match[1].toUpperCase() !== article.key) return null;
			}
			return u.href;
		}
		catch (_) { return null; }
	}
	async function readPublisherPDF(response, article, initialURL) {
		function rejectPDF(reason) {
			response.body?.cancel().catch(()=>{});
			throw Object.assign(new Error(reason),{paperLoopReason:reason});
		}
		const limit = 64 * 1024 * 1024;
		if (response.status === 401) return rejectPDF('LOGIN_REQUIRED');
		if (response.status === 429) return rejectPDF('VERIFICATION_REQUIRED');
		const gate = redirected({url:response.url});
		if (gate !== 'PAGE_CHANGED') return rejectPDF(gate);
		if (Number(response.headers.get('content-length')) > limit) return rejectPDF('PDF_TOO_LARGE');
		if (!response.body) return rejectPDF(response.status === 403 ? 'ACCESS_DENIED' : 'PDF_FAILED');
		const html = /(?:html|text\/plain)/i.test(response.headers.get('content-type') || '');
		const reader = response.body.getReader(), chunks = [];
		let size = 0, pdfHeader = false;
		const sample = new Uint8Array(16384);
		for (;;) {
			const {done, value} = await reader.read();
			if (done) break;
			if (size < sample.length) sample.set(value.subarray(0, sample.length - size), size);
			size += value.byteLength;
			if (size > limit) { await reader.cancel(); return rejectPDF('PDF_TOO_LARGE'); }
			if (size >= 5 && !pdfHeader) {
				pdfHeader = !html && sample[0] === 37 && sample[1] === 80 && sample[2] === 68 && sample[3] === 70 && sample[4] === 45;
				if (!pdfHeader && size >= sample.length) { await reader.cancel(); break; }
			}
			chunks.push(value);
		}
		if (!pdfHeader) {
			// Some publishers return a login page with HTTP 200 and even a PDF
			// content type. Only inspect a bounded prefix, never send it on.
			const body = new TextDecoder().decode(sample.subarray(0, size));
			if (/verify you are human|captcha|验证码|安全验证|just a moment|are you a robot/i.test(body)) return rejectPDF('VERIFICATION_REQUIRED');
			if (/sign in|log in|登录|机构认证/i.test(body)) return rejectPDF('LOGIN_REQUIRED');
			return rejectPDF(html || response.status === 403 ? 'ACCESS_DENIED' : 'PDF_FAILED');
		}
		if (response.status === 403) return rejectPDF('ACCESS_DENIED');
		if (!response.ok || response.status === 206 || !pdfURL(response.url, article, initialURL)) return rejectPDF('PDF_FAILED');
		const data = new Uint8Array(size);
		let offset = 0;
		for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
		if (!new TextDecoder('latin1').decode(data.subarray(Math.max(0,size-4096))).includes('%%EOF')) return rejectPDF('PDF_FAILED');
		return data.buffer;
	}
	function publisherViewer(tab, article) {
		if (tab.incognito || tab.pendingUrl || tab.status !== 'complete'
			|| !/^https:\/\/pdf\.sciencedirectassets\.com\//i.test(tab.url)) return false;
		const url = pdfURL(tab.url, article);
		if (!url) return false;
		// Avoid preferring a stale, already expired publisher link over a new one.
		const query = new URL(url).searchParams;
		const expires = query.get('Expires');
		if (expires && /^\d+$/.test(expires) && Number(expires)*1000 <= Date.now()+5000) return false;
		const stamp = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(query.get('X-Amz-Date'));
		const seconds = query.get('X-Amz-Expires');
		if (stamp && seconds && /^\d+$/.test(seconds)) {
			const [,y,m,d,h,min,s] = stamp;
			if (Date.UTC(+y,m-1,+d,+h,+min,+s)+Number(seconds)*1000 <= Date.now()+5000) return false;
		}
		return true;
	}
	// Follow the publisher's visible View PDF entry in a normal tab. Some
	// publishers issue the temporary file URL only for top-level navigation.
	// Leave any account prompt, verification or unexpected page for the user.
	async function openPublisherViewer(tab, article, entry, current, owned) {
		const result = await browser.tabs.create({windowId:tab.windowId, openerTabId:tab.id, url:entry, active:false});
		owned.id = result.id;
		for (let i=0; i<100; i++) {
			if (!await current()) return {reason:'PAGE_CHANGED'};
			const page = await browser.tabs.get(owned.id);
			if (!page || page.incognito || page.windowId !== tab.windowId) return {reason:'PAGE_CHANGED'};
			if (page.status === 'complete' && !page.pendingUrl && page.url && page.url !== 'about:blank') {
				const gate = redirected(page);
				if (gate !== 'PAGE_CHANGED') return {reason:gate};
				const url = pdfURL(page.url, article);
				if (!url) {
					// Edge can publish a complete intermediate document before
					// navigating the helper to the signed main.pdf. Wait only on
					// this untouched helper. Never fetch an unverified destination.
					const host = new URL(page.url).hostname;
					if (i < 20 && !owned.touched && !page.active
							&& (page.url === 'edge://newtab/' || page.url === 'chrome://newtab/'
								|| host === 'www.sciencedirect.com' || host === 'sciencedirect.com')) {
						await Zotero.Promise.delay(250);
						continue;
					}
					return {reason:'PAGE_CHANGED'};
				}
				if (/^https:\/\/pdf\.sciencedirectassets\.com\//i.test(url) && !publisherViewer(page,article)) {
					return {reason:'PDF_FAILED'};
				}
				owned.url = page.url;
				return {url};
			}
			await Zotero.Promise.delay(250);
		}
		return {reason:'LOAD_TIMEOUT'};
	}
	async function tryPDF(article, prepared, parent, tab, current, openPageOnly) {
		const {libraryID, itemKey} = parent;
		if (parent.hasPDF === true) return {state:'saved', itemKey};
		if (parent.filesEditable === false) return outcome('FILES_NOT_EDITABLE', itemKey);
		if (!Zotero.Connector.getPref('downloadAssociatedFiles')) return outcome('DOWNLOAD_DISABLED', itemKey);
		const owned = {};
		const activated = info => { if (info.tabId === owned.id) owned.touched = true; };
		try {
			let url = pdfURL(prepared.pdf, article);
			if (article.site === 'arxiv' && !url) url = pdfURL('/pdf/' + article.key.slice(6), article);
			if (!await current()) return outcome('PAGE_CHANGED', itemKey);
			if (article.site === 'acs' || article.site === 'cnki') {
				// New ACS pages and CNKI's order endpoint publish the primary file
				// on the article button even if a generic translator omits it.
				const currentLink = (prepared.viewLinks||[]).filter(a=>a.view)
					.map(a=>pdfURL(a.url,article)).find(Boolean);
				url=currentLink||url;
			}
			if (article.site === 'sciencedirect') {
				const links = (prepared.viewLinks || []).map(a => ({url:pdfURL(a.url, article), view:a.view === true}))
					.filter(a => a.url);
				const entry = links.find(a => a.view) || links[0];
				const pages = await browser.tabs.query({windowId:tab.windowId,url:'https://pdf.sciencedirectassets.com/*'});
				const matching = pages.filter(p => p.windowId === tab.windowId && publisherViewer(p,article))
					.sort((a,b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
				if (matching) url = matching.url;
				else if (entry?.view && !openPageOnly && /^https:\/\/(?:www\.)?sciencedirect\.com\//i.test(entry.url)
						&& !/^(?:1|true)$/i.test(new URL(entry.url).searchParams.get('download'))) {
					if (!await current()) return outcome('PAGE_CHANGED', itemKey);
					browser.tabs.onActivated.addListener(activated);
					const opened = await openPublisherViewer(tab, article, entry.url, current, owned);
					if (opened.reason) return outcome(opened.reason, itemKey);
					url = opened.url;
				}
				else if (entry) url = entry.url;
			}
			if (!url) return outcome('NO_PDF_LINK', itemKey);
			if (!await current()) return outcome('PAGE_CHANGED', itemKey);
			const imported = await Zotero.ItemSaver.saveExistingPDFToZotero({
				url, mimeType:'application/pdf', libraryID, itemKey, title:'Full Text PDF',
				articleURL:article.url, referrer:new URL(url).origin===new URL(article.url).origin
					? article.url : new URL(article.url).origin
			},tab,async response=>{
				const bytes = await readPublisherPDF(response,article,url);
				if (!await current()) throw Object.assign(new Error('PAGE_CHANGED'),{paperLoopReason:'PAGE_CHANGED'});
				return bytes;
			});
			if (imported?.hasPDF === true && imported.itemKey === itemKey) {
				if (owned.url && !owned.touched) {
					try {
						const page = await browser.tabs.get(owned.id);
						if (!owned.touched && !page.active && !page.pinned && !page.audible && !page.pendingUrl
							&& page.windowId === tab.windowId && page.url === owned.url) await browser.tabs.remove(owned.id);
					}
					catch (_) { /* Closing an untouched helper tab is best effort. */ }
				}
				return {state:'saved', itemKey};
			}
		}
		catch (e) { return outcome(e?.paperLoopReason || 'PDF_FAILED', itemKey); }
		finally { browser.tabs.onActivated.removeListener(activated); }
		return outcome('PDF_FAILED', itemKey);
	}
	async function collect(tab, article, job, authorize) {
		const bridge = globalThis.PaperLoopAgentBrowser;
		const documentKey = bridge.documentKey(tab);
		const current = async () => {
			const live = await browser.tabs.get(tab.id);
			return same(live, article) && live.url === tab.url && live.status === 'complete';
		};
		let writing = false;
		try {
			// On an extension reload, an existing tab can still be listed as
			// complete even though it no longer has a listening content script.
			const ready = await bounded(bridge.ensure(tab).catch(() => false), 12000, false);
			if (!ready) return outcome('TAB_UNAVAILABLE');
			if (!await current()) return outcome('PAGE_CHANGED');
			const doi = (Zotero.Utilities.cleanDOI(job.doi || '') || '').toLowerCase();
			if (job.doi && !doi) return outcome('DOI_MISMATCH');
			const nonce = crypto.randomUUID();
			const prepared = await bounded(invoke(tab, 'prepare', tab.url, nonce, doi).catch(() => null),
				60000, {reason:'LOAD_TIMEOUT'});
			if (!prepared || prepared.reason) return outcome(prepared?.reason || 'TAB_UNAVAILABLE');
			if (prepared.url !== tab.url || !await current()) return outcome('PAGE_CHANGED');
			if (doi && prepared.doi !== doi) return outcome('DOI_MISMATCH');
			if (article.site === 'acs' && (!/^10\.1021\/[a-z0-9][a-z0-9.-]{2,95}$/i.test(prepared.doi || '')
					|| (article.acsDOI && prepared.doi !== article.acsDOI))) return outcome('DOI_MISMATCH');
			const {libraryID, targetID} = job;
			// Refresh standalone's attachment preferences even on a cold MV3 start.
			await Zotero.Connector.ping();
			const targets = await bridge.targets();
			if (!targets.some(t => t.targetID === targetID && Number(t.libraryID) === libraryID)) return outcome('TARGET_MISMATCH');
			const keys = await associationKeys(documentKey, article);
			let oldKey = job.previousItemKey;
			for (const key of keys.read) {
				const link = await bridge.readLink(key, libraryID);
				if (!link) continue;
				if (Number(link.libraryID) !== libraryID || !validKey(link.itemKey)
						|| (oldKey && oldKey !== link.itemKey)) return outcome('ITEM_CONFLICT');
				oldKey = link.itemKey;
			}
			let parent;
			if (oldKey) {
				const remote = await Zotero.Connector.callMethod('paperloop/state', {targetID, libraryID, itemKey:oldKey});
				if (remote?.status !== 'existing' || remote.libraryID !== libraryID || remote.itemKey !== oldKey
						|| (doi && remote.doi?.toLowerCase() !== doi)
						|| (remote.doi && prepared.doi && remote.doi.toLowerCase() !== prepared.doi)) return outcome('ITEM_CONFLICT');
				parent = {libraryID, itemKey:oldKey, noteKey:remote.noteKey, hasPDF:remote.hasPDF, filesEditable:remote.filesEditable};
			}
			if (!await current()) return outcome('PAGE_CHANGED');
			let createTicket;
			try { createTicket = await authorize(); } catch (_) {}
			if (typeof createTicket !== 'string' || !/^[a-f0-9]{32}$/.test(createTicket)) return outcome('AUTHORIZATION_EXPIRED');
			if (!await current()) return outcome('PAGE_CHANGED');
			if (parent) {
				const guard = await invoke(tab, 'check', tab.url);
				if (!guard || guard.reason) return outcome(guard?.reason || 'PAGE_CHANGED');
				writing = true;
				const classified = await Zotero.Connector.callMethod('paperloop/append-note', {
					libraryID, itemKey:oldKey, targetID, mode:'upsert', note:''
				});
				if (classified?.itemKey !== oldKey || Number(classified.libraryID) !== libraryID) return outcome('SAVE_UNCONFIRMED');
				parent.noteKey = classified.noteKey || parent.noteKey;
			}
			else {
				writing = true;
				parent = await invoke(tab, 'commit', tab.url, nonce, targetID, createTicket, article.url);
				if (parent?.reason) return outcome(parent.reason);
				if (!validKey(parent?.itemKey) || Number(parent.libraryID) !== libraryID) return outcome('SAVE_UNCONFIRMED');
			}
			const {itemKey} = parent;
			for (const key of keys.write) {
				await bridge.writeLink(key, {libraryID, targetID, itemKey, noteKey:parent.noteKey, doi:prepared.doi});
			}
			if (!await current()) return outcome('PAGE_CHANGED', itemKey);
			const [result] = await Promise.all([
				tryPDF(article, prepared, parent, tab, current, job.openPageOnly),
				bridge.snapshot(tab, {libraryID, itemKey}).catch(() => undefined)
			]);
			return result;
		}
		catch (_) { return outcome(writing ? 'SAVE_UNCONFIRMED' : 'ZOTERO_UNAVAILABLE'); }
	}
	// tabs.reload resolves before navigation completes. Wait for the new page
	// in this tab, even when loading finishes before the API call returns.
	async function reloadArticle(tab) {
		const updates = browser.tabs.onUpdated;
		let done;
		const loaded = new Promise(resolve => { done = resolve; });
		const updated = (id, change) => {
			if (id === tab.id && change.status === 'complete') done(true);
		};
		updates.addListener(updated);
		try {
			return await bounded(browser.tabs.reload(tab.id).then(() => loaded), 15000, false);
		}
		finally { updates.removeListener(updated); }
	}
	globalThis.PaperLoopRunAgentJob = async function(job, authorize) {
		const article = PaperLoopAgentURL.parse(job?.url);
		if (!article || !job.id || typeof authorize !== 'function' || !/^[CL][1-9]\d*$/.test(job.targetID)
				|| !Number.isSafeInteger(job.libraryID) || job.libraryID < 1
				|| (job.previousItemKey && !validKey(job.previousItemKey))) return outcome('INVALID_JOB');
		let tab, created = false, touched = false, authorizationStarted = false, retried = false;
		const activated = info => { if (info.tabId === tab?.id) touched = true; };
		// Some publishers redirect to a blank HTTP error document. Record only
		// the status of this task's top-level navigation, never response headers.
		let rejection;
		const received = request => {
			if (request.tabId !== tab?.id || request.frameId !== 0 || request.type !== 'main_frame') return;
			rejection = request.statusCode === 403 ? 'ACCESS_DENIED' : request.statusCode === 401 ? 'LOGIN_REQUIRED' : null;
		};
		const events = browser.webRequest?.onHeadersReceived;
		const authorizeOnce = () => {
			if (authorizationStarted) return false;
			authorizationStarted = true;
			return authorize();
		};
		try {
			events?.addListener(received,{urls:['https://*.cnki.net/*','https://*.sciencedirect.com/*','https://pubs.acs.org/*','https://arxiv.org/*'],types:['main_frame']});
			const tabs = (await browser.tabs.query({windowType:'normal'})).filter(t => !t.incognito);
			const matches = tabs.filter(t => same(t, article));
			const score = t => (t.discarded || t.frozen ? -16 : 0) + (t.status === 'complete' && !t.pendingUrl ? 8 : 0)
				+ (t.active ? 4 : 0) + (t.url === job.url ? 2 : 0) + (t.highlighted ? 1 : 0);
			tab = matches.sort((a,b) => score(b)-score(a) || (b.lastAccessed||0)-(a.lastAccessed||0))[0];
			if (!tab && job.openPageOnly) return outcome('PAGE_NOT_OPEN');
			if (!tabs.length) return outcome('TAB_UNAVAILABLE');
			const openFresh = async windowId => {
				tab = await browser.tabs.create({windowId, url:article.url, active:false});
				created = true;
				browser.tabs.onActivated.addListener(activated);
			};
			const runTab = async () => {
				const end = Date.now() + 45000;
				while (true) {
					tab = await browser.tabs.get(tab.id);
					if (tab.incognito || tab.discarded || tab.frozen) return outcome('TAB_UNAVAILABLE');
					if (tab.status === 'complete' && !tab.pendingUrl && tab.url && tab.url !== 'about:blank') break;
					if (Date.now() >= end) return outcome('LOAD_TIMEOUT');
					await Zotero.Promise.delay(300);
				}
				if (rejection) return outcome(rejection);
				if (!same(tab, article)) return outcome(redirected(tab));
				return bounded(PaperLoopAgentBrowser.withSaveLock(tab, () => collect(tab, article, job, authorizeOnce)),
					220000, outcome('SAVE_UNCONFIRMED'));
			};
			if (!tab) await openFresh(tabs[0].windowId);
			let result = await runTab();
			// One recovery per claim, only before authorization. Refresh a private
			// background tab in place. Preserve user tabs and unsaved drafts.
			const recoverable = ['TAB_UNAVAILABLE','NO_TRANSLATOR','UNSUPPORTED_ITEM','LOAD_TIMEOUT'];
			if (!job.openPageOnly && !authorizationStarted && recoverable.includes(result.reason)) {
				const old = await browser.tabs.get(tab.id);
				if (!same(old, article) || old.url !== tab.url || old.pendingUrl || old.windowId !== tab.windowId)
					return outcome(redirected(old));
				if (rejection) return outcome(rejection);
				const gate = redirected(old);
				if (gate !== 'PAGE_CHANGED') return outcome(gate);
				if (result.reason !== 'TAB_UNAVAILABLE') {
					if (old.status !== 'complete') return result;
					const status = await invoke(old, 'check', old.url).catch(() => null);
					if (!status || status.reason) return outcome(status?.reason || 'TAB_UNAVAILABLE');
				}
				if (created) {
					const live = await browser.tabs.get(old.id);
					if (touched || live.active || live.pinned || live.audible || live.highlighted
							|| live.windowId !== old.windowId || live.url !== old.url || live.pendingUrl
							|| live.status !== 'complete' || !same(live, article)) return result;
					retried = true;
					if (!await reloadArticle(live)) return {...outcome('LOAD_TIMEOUT'),retried};
				}
				else {
					await openFresh(old.windowId);
					retried = true;
				}
				result = await runTab();
			}
			if (created && !touched && result.state === 'saved') {
				try {
					const latest = await browser.tabs.get(tab.id);
					if (!touched && !latest.active && !latest.pinned && !latest.audible && !latest.pendingUrl
							&& latest.windowId === tab.windowId && latest.url === tab.url
							&& same(latest, article)) await browser.tabs.remove(tab.id);
				}
				catch (_) { /* A user can close the page after the save. */ }
			}
			return retried ? {...result, retried} : result;
		}
		catch (_) { return {...outcome(authorizationStarted ? 'SAVE_UNCONFIRMED' : 'TAB_UNAVAILABLE'), retried}; }
		finally { events?.removeListener(received); if (created) browser.tabs.onActivated.removeListener(activated); }
	};
})();
