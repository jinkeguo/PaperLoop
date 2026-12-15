/* A local-first, image-aware notebook. Never changes the host page's layout. */
Zotero.PaperLoopSidebar = new function () {
	const sidebar = this;
	// Use the existing wire protocol directly: the injected Zotero namespace is
	// temporarily incomplete during startup/reinjection, while runtime is ready.
	const api = new Proxy({}, {get:(_,method)=>async(...args)=>{
		try {
			const result = await browser.runtime.sendMessage(['Connector_Browser.'+method,args]);
			if (Array.isArray(result) && result[0] === 'error') {
				const detail=JSON.parse(result[1]);const error=new Error(detail.message);Object.assign(error,detail);throw error;
			}
			if (result === undefined) throw new Error('PaperLoop 后台未响应，请重新加载扩展并刷新当前网页');
			return result;
		} catch(error) {
			if (/Extension context invalidated|Receiving end does not exist/i.test(error.message||'')) throw new Error('PaperLoop 已更新，请刷新当前网页后继续；本机草稿仍保留');
			throw error;
		}
	}});
	const DRAFT = 'paperloop:notebookDraft:v1:';
	const libraryDraftKey = (url, libraryID) => 'paperloop:notebookDraft:v2:'+libraryID+':'+url;
	const APPEARANCE = 'paperloop:appearance:v1';
	const EMPTY = '<div data-schema-version="9"><h1>PaperLoop 思考</h1><p></p></div>';
	const TAGS = 'div p h1 h2 h3 h4 h5 h6 br strong b em i u s strike sub sup span a img blockquote ul ol li table thead tbody tr td th hr pre code'.split(' ');
	let host, shadow, el = {}, state, generation = 0, dismissedDocumentKey;
	let baseHTML = '', savedHTML = '', shellHTML = EMPTY, dirty = false, saving = false;
	let draftTimer, refreshTimer, refreshJob, showQueue = Promise.resolve(), writes = Promise.resolve();
	let targets = [], remoteConflict = null, lang = 'zh';
	let appearance = {font:'standard',theme:'cowcat',mode:'light',art:'ink',width:480,height:760,left:null,top:24};
	let prefPromise, geometryTimer;
	let syncEpoch=0;
	let autoSaveTimer,autoSaving=false,composing=false,editRevision=0;
	// A save that hears nothing for this long releases the panel. Progress
	// messages from the background re-arm it, so long image batches still finish.
	const SAVE_STALL_MS=240000;
	let saveRun=0,saveWatchdog,kickSaveWatchdog=()=>{};
	let gallery, flow, activeView='notes', imagesBusy=false, pendingRead=0, pendingCount=0, savedImageCount=0;
	let importing=false,reviewRestore=false,restoring=false,initializing=false,draftReadable=true;
	const t = (zh,en) => lang === 'en' ? en : zh;
	const currentKey = () => { const u = new URL(location.href); u.hash = ''; return u.href; };
	const valid = token => !!host && token === generation;
	const backupIdentity = () => state.remote&&state.selectedTarget&&state.remote.libraryID===state.selectedTarget.libraryID?{libraryID:state.remote.libraryID,itemKey:state.remote.itemKey}:{};
	const allImages = () => flow?flow.images():[...el.editor.querySelectorAll('img[data-attachment-key]')];
	const escape = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
	const errorText = e => e && e.message || t('操作失败，请确认 Zotero 已打开','Operation failed. Check Zotero is open.');
	// Cloudflare/CNKI checks replace the article, so the translator only reports an English
	// "could not scrape" error. Tell the user what to do instead.
	const botCheckPage = () => /^\s*(请稍候|Just a moment|安全验证|Attention Required|Are you a robot)/i.test(document.title)||/\/verify\//.test(location.pathname)||/Are you a robot\?|Verify you are human|请完成安全验证|拖动下方拼图/i.test((document.body&&document.body.innerText||'').slice(0,2000));
	const saveErrorText = e => botCheckPage() ? t('网页正在进行人机验证，请先在网页上完成验证，等文章显示后再保存；笔记内容仍保留在面板中，请确认草稿状态','This page is showing a robot check. Complete it, then save again once the article appears. Your notes remain in the panel; check the draft status.') : errorText(e);
	function pageDOI() {
		for (const node of document.querySelectorAll('meta[name="citation_doi"],meta[name="dc.identifier"],meta[name="DC.Identifier"],meta[name="prism.doi"]')) {
			const match = String(node.content).match(/10\.\d{4,9}\/[^\s"'<>?#]+/i); if (match) return match[0];
		}
		return '';
	}
	function params(extra={}) {
		return {documentKey:state.documentKey, targetID:state.selectedTarget && state.selectedTarget.targetID, doi:pageDOI(), ...extra};
	}
	// Identifies the article shown, independent of its URL.
	const fingerprint = () => pageDOI().toLowerCase() || document.title;
	// Allow only known tracking changes; stale SPA metadata is not proof that
	// adding an article identifier is safe. Keep this rule identical in Images.
	function sameDocument(a, b) {
		try {
			const x=new URL(a), y=new URL(b);
			if (x.origin!==y.origin || x.pathname!==y.pathname) return false;
			// Only known tracking parameters are non-identifying. Never infer that
			// adding/removing an arbitrary id, v, filename, or repeated value is safe.
			const identity = url => JSON.stringify([...url.searchParams].filter(([key]) =>
				!/^utm_/i.test(key) && !/^(?:fbclid|gclid|msclkid|via)$/i.test(key) && key.toLowerCase()!=='via=ihub'
			).sort(([ak,av],[bk,bv])=>ak.localeCompare(bk)||av.localeCompare(bv)));
			return identity(x)===identity(y);
		} catch (_) { return false; }
	}
	function clean(html) {
		const safe = DOMPurify.sanitize(String(html || ''), {ALLOWED_TAGS:TAGS,
			ALLOWED_ATTR:['data-schema-version','data-citation-items','data-citation','data-annotation','data-attachment-key','data-colwidth','class','title','alt','width','height','colspan','rowspan','href','style'],
			ADD_URI_SAFE_ATTR:['data-schema-version','data-citation-items','data-citation','data-annotation','data-attachment-key','data-colwidth','width','height','colspan','rowspan'],
			ALLOW_DATA_ATTR:false, ALLOW_ARIA_ATTR:false, FORBID_ATTR:['src','srcset','id'], ALLOWED_URI_REGEXP:/^(https?:\/\/|zotero:\/\/|#)/i});
		const doc = new DOMParser().parseFromString(safe, 'text/html');
		for (const node of doc.querySelectorAll('[style]')) {
			const style = node.getAttribute('style').split(';').filter(v => /^(color|background-color|text-align|font-weight|font-style|text-decoration|width|height)\s*:\s*[\w\s#.,%()\-]+$/i.test(v.trim())).join(';');
			if (style) node.setAttribute('style',style); else node.removeAttribute('style');
		}
		// DOMPurify can reverse attribute order on successive passes. Compare and
		// serialize one canonical order so harmless image markup never conflicts.
		for(const node of doc.querySelectorAll('*')){
			if(node.hasAttribute('class')&&!node.getAttribute('class').trim())node.removeAttribute('class');
			const attrs=[...node.attributes].map(a=>[a.name,a.value]).sort((a,b)=>a[0].localeCompare(b[0]));
			for(const attr of [...node.attributes])node.removeAttribute(attr.name);
			for(const [name,value]of attrs)node.setAttribute(name,value);
		}
		return doc.body.innerHTML;
	}
	function parts(html) {
		const doc = new DOMParser().parseFromString(clean(html || EMPTY),'text/html');
		let root = doc.querySelector('body > div[data-schema-version]');
		if (!root) { root = doc.createElement('div'); root.setAttribute('data-schema-version','9'); root.append(...doc.body.childNodes); doc.body.append(root); }
		const heading = root.firstElementChild;
		const header = heading && heading.tagName === 'H1' && /^PaperLoop 思考\s*$/.test(heading.textContent) ? heading.outerHTML : '<h1>PaperLoop 思考</h1>';
		if (heading && heading.outerHTML === header) heading.remove();
		return {root, header, content:root.innerHTML};
	}
	function serialize() {
		const part = parts(shellHTML);
		part.root.innerHTML = part.header + clean(flow?flow.serialized():el.editor.innerHTML);
		return part.root.outerHTML;
	}
	function comparable(html) {
		const part=parts(html);part.root.innerHTML=part.header+part.content;
		return part.root.outerHTML;
	}
	const equivalent=(a,b)=>Zotero.PaperLoopSync.equal(clean(a),clean(b));
	function scheduleAutoSave(delay=1800){
		clearTimeout(autoSaveTimer);
		if(!host||initializing||!draftReadable||!dirty||saving||imagesBusy||importing||reviewRestore||composing||remoteConflict||!state.remote?.noteKey||state.remote.status!=='existing')return;
		const token=generation;
		autoSaveTimer=setTimeout(()=>{if(valid(token)&&!document.hidden&&!gallery.renameEditor)sidebar.save({automatic:true});},delay);
	}
	function emptyNote(html) {
		const part=parts(html);
		return !part.root.textContent.trim() && !part.root.querySelector('img,table,a,hr,[data-citation],[data-annotation]');
	}
	function invalidateSync() { syncEpoch++;refreshJob=null; }
	function message(value, kind='neutral') {
		if (!host) return; el.status.textContent = value; el.status.dataset.kind = kind; echo();
	}
	// The footer already shows the sync state; hide the status line when it would repeat it.
	function echo() { if (host) el.status.dataset.echo = String(!!el.status.textContent && el.status.textContent === el.draft.textContent); }
	function draft(text, kind) { if (!host) return; el.draft.textContent = text; el.draft.dataset.state = kind; echo(); }
	// Only the extension options page can pair or revoke. The sidebar sees a
	// small display state and can take the user directly to those controls.
	// Open the controls in the existing closed sidebar. The page cannot read
	// the scoped status or submit commands through a window message.
	function mountAgentMenu(){
		const menu=el.agentMenu=document.createElement('section');
		menu.className='agent-menu';menu.hidden=true;menu.id='pl-agent-menu';
		menu.setAttribute('aria-label','Agent');
		menu.innerHTML=`<header class="am-top">
			<div><svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="m11 3 2.3 6.7L20 12l-6.7 2.3L11 21l-2.3-6.7L2 12l6.7-2.3Z"/><path d="M19 2v6M16 5h6"/></svg><h3>Agent</h3></div>
			<div><button type="button" data-op="language"></button><button type="button" data-op="close">×</button></div>
		</header>
		<div class="am-body">
			<div class="am-device"><div><strong class="am-title"></strong><p class="am-sub"></p></div><button type="button" data-op="pause"></button></div>
			<p class="am-tip"></p>
			<div class="am-setup" hidden>
				<button type="button" data-op="pairing"></button>
				<div class="am-pair" hidden><input class="am-code" type="text" maxlength="8" autocomplete="off" spellcheck="false" autocapitalize="characters"><button type="button" data-op="pair"></button></div>
			</div>
			<section class="am-grants" hidden><h4></h4><div class="am-rows"></div></section>
			<section class="am-activity" hidden><h4></h4><div class="am-tasks"></div></section>
			<p class="am-error" role="status" hidden></p>
			<div class="am-end" hidden><span></span><button type="button" data-op="forget"></button><button type="button" data-op="cancel"></button><button type="button" data-op="disconnect"></button></div>
		</div>`;
		el.footer.before(menu);
		el.agent.setAttribute('aria-expanded','false');el.agent.setAttribute('aria-controls',menu.id);
		menu.addEventListener('click',event=>{
			const button=event.target.closest('button[data-op]');
			if(!event.isTrusted||!button||menu.hidden||button.disabled)return;
			const op=button.dataset.op;
			if(op==='close')return toggleAgentMenu(false);
			if(op==='language'){changeLanguage();return;}
			if(op==='pairing'){
				const pair=menu.querySelector('.am-pair');pair.hidden=!pair.hidden;
				if(!pair.hidden)menu.querySelector('.am-code').focus();
				return;
			}
			if(op==='disconnect'||op==='cancel'){
				el.confirmAgent=op==='disconnect';drawAgentMenu(true);return;
			}
			if(op==='forget'&&el.confirmAgent)return queryAgentMenu({command:'disconnect'});
			if(op==='pair'){
				const code=menu.querySelector('.am-code').value.trim().toUpperCase();
				if(!/^[0-9A-F]{8}$/.test(code))return agentFeedback(t('请输入 8 位配对码','Enter the 8-character pairing code.'));
				return queryAgentMenu({command:'pair',code});
			}
			const data=el.menuData;
			if(!data?.connected||!['pause','enable','default'].includes(op))return;
			queryAgentMenu({command:'control',op,key:button.dataset.key,
				value:op==='pause'?!data.paused:button.getAttribute('aria-checked')!=='true',revision:data.revision});
		});
		menu.addEventListener('keydown',event=>{
			if(event.key==='Escape'){event.preventDefault();event.stopPropagation();toggleAgentMenu(false);}
			if(event.target.matches('input'))event.stopPropagation();
		});
	}
	function changeLanguage(){
		lang=lang==='en'?'zh':'en';
		browser.storage.local.set({'paperloop:language:v1':lang}).catch(Zotero.logError);
		render();drawAgentMenu(true);
	}
	// Keep open reading tabs in the same language without replacing their editors.
	browser.storage?.onChanged?.addListener((changes,area)=>{
		if(area!=='local'||!changes['paperloop:language:v1'])return;
		const next=changes['paperloop:language:v1'].newValue==='en'?'en':'zh';
		if(lang===next)return;
		lang=next;
		if(host&&state&&el.agentMenu){render();drawAgentMenu(true);}
	});
	function toggleAgentMenu(open){
		if(!el.agentMenu)return;
		el.settings.hidden=el.picker.hidden=el.backups.hidden=true;
		el.agentMenu.hidden=!open;el.panel.dataset.agent=open?'open':'closed';
		el.agent.setAttribute('aria-expanded',String(open));el.confirmAgent=false;
		el.agentMenu.querySelector('.am-code').value='';el.agentMenu.querySelector('.am-pair').hidden=true;
		el.menuData=null;el.menuStatusFailed=false;el.menuStamp='';el.menuGeneration=(el.menuGeneration||0)+1;el.menuPending=false;el.agentMenu.removeAttribute('aria-busy');
		agentFeedback('');
		if(!open){el.agent.focus({preventScroll:true});return;}
		drawAgentMenu(true);queryAgentMenu({command:'status',refresh:true});
		el.agentMenu.tabIndex=-1;el.agentMenu.focus({preventScroll:true});
	}
	function agentFeedback(text){
		const n=el.agentMenu.querySelector('.am-error');n.textContent=text;n.hidden=!text;
	}
	async function queryAgentMenu(action={command:'status'}){
		if(!host||!el.agentMenu||el.agentMenu.hidden||el.menuPending)return;
		const view=el,ticket=view.menuGeneration,regular=action.command==='status';
		view.menuPending=true;
		if(!regular){view.agentMenu.setAttribute('aria-busy','true');agentFeedback('');}
		try{
			const result=await browser.runtime.sendMessage({type:'paperloop-agent-menu',...action});
			if(!result?.ok)throw new Error(result?.error||'OFFLINE');
			if(view!==el||ticket!==view.menuGeneration)return;
			if(!regular||!result.connected)view.confirmAgent=false;
			if(result.connected)view.agentMenu.querySelector('.am-code').value='';
			if(view.menuStatusFailed){agentFeedback('');view.menuStatusFailed=false;}
			view.menuData=result;
			drawAgentMenu();if(!regular)refreshAgent();
		}catch(error){
			if(view!==el||ticket!==view.menuGeneration)return;
			view.menuStatusFailed=regular;
			const labels={
				BAD_CODE:['配对码无效，请在 Zotero 重新查看。','Check the code in Zotero.'],
				PAIRING_REQUIRED:['连接已失效，请在 Zotero 中重新连接。','Reconnect in Zotero.'],
				JOB_CONFLICT:['分类状态已变化，请核对后重试。','Collections changed. Check the list and try again.'],
				STORAGE_FAILED:['浏览器本地存储不可用。','Local browser storage is unavailable.']
			};
			agentFeedback(t(...(labels[error.message]||['无法连接，请确认 Zotero 已打开。','Open Zotero to reconnect.'])));
		}finally{
			if(view===el&&ticket===view.menuGeneration){view.menuPending=false;view.agentMenu.removeAttribute('aria-busy');}
		}
	}
	function drawAgentMenu(force=false){
		const menu=el.agentMenu;if(!menu||menu.hidden)return;
		const data=el.menuData||{},connected=!!data.connected;
		const stamp=JSON.stringify([data,lang,el.confirmAgent]);
		if(!force&&el.menuStamp===stamp)return;
		el.menuStamp=stamp;
		const find=q=>menu.querySelector(q),btn=op=>find('[data-op="'+op+'"]');
		const make=(parent,tag,cls,text)=>{
			const n=document.createElement(tag);n.className=cls;
			if(text!=null)n.textContent=text;parent.append(n);return n;
		};
		btn('language').textContent=t('EN','中文');btn('close').setAttribute('aria-label',t('返回笔记','Back to notes'));
		const offline=data.progress==='offline',paused=data.paused||data.idle;
		find('.am-title').textContent=!el.menuData?t('正在连接…','Connecting…'):!connected?t('连接 Zotero','Connect to Zotero'):
			offline?t('等待 Zotero','Waiting for Zotero'):paused?t('已暂停收藏','Collection paused'):
			data.progress==='running'?t('正在收藏','Saving a paper'):t('已连接 Zotero','Connected to Zotero');
		find('.am-title').dataset.state=connected&&!paused&&!offline?'on':paused||offline?'paused':'off';
		find('.am-sub').textContent=[data.browser,data.fingerprint].filter(Boolean).join(' · ');
		btn('pause').hidden=!connected||data.idle;btn('pause').disabled=offline;
		btn('pause').textContent=data.paused?t('恢复收藏','Resume'):t('暂停收藏','Pause');
		const tip=find('.am-tip');
		tip.textContent=!connected?data.lastReason==='disconnect_unconfirmed'?t('本机已断开，请在 Zotero 确认授权已关闭。','Disconnected here. Check access in Zotero.'):
			t('在 Zotero 的 PaperLoop 菜单选择分类，点击上方标识对应的浏览器即可。','Choose a collection in the PaperLoop menu in Zotero and connect the browser with this ID.'):
			offline?t('请打开 Zotero，等待重新连接。','Open Zotero to reconnect.'):
			data.idle?t('开启一个分类即可恢复收藏。','Turn on a collection to resume.'):
			data.paused?t('所有分类的新任务已暂停。','New tasks are paused for all collections.'):
			data.waiting==='access_denied'?t('网站拒绝访问，请在论文页检查网络和访问权限。','Open the article and check your network and access rights.'):
			data.waiting?t('请在论文页完成登录或验证，再让 Agent 继续。','Sign in or verify on the article page, then ask Agent to resume.'):
			data.mode==='remember'?t('下次打开 Zotero 时自动连接。','Reconnects when Zotero reopens.'):t('退出 Zotero 后断开。','Disconnects when Zotero quits.');
		find('.am-setup').hidden=connected||!el.menuData;btn('pairing').textContent=t('使用配对码','Use a pairing code');
		const code=find('.am-code');code.placeholder=t('8 位配对码','8-character code');code.setAttribute('aria-label',code.placeholder);
		btn('pair').textContent=t('连接','Connect');
		find('.am-grants').hidden=find('.am-activity').hidden=find('.am-end').hidden=!connected;
		find('.am-grants h4').textContent=t('收藏分类','Collections');find('.am-activity h4').textContent=t('最近提取任务','Recent tasks');
		const rows=find('.am-rows'),tasks=find('.am-tasks'),focused=shadow.activeElement?.dataset;
		rows.replaceChildren();tasks.replaceChildren();
		for(const d of data.collections||[]){
			const row=make(rows,'div','am-row'),name=make(row,'span','am-name',d.collectionName);name.title=d.collectionName;
			if(d.available===false)make(row,'span','am-site',t('不可写','Read only'));
			else if(d.enabled!==false){
				const def=make(row,'button','am-default',d.isDefault?t('默认','Default'):t('设为默认','Set default'));
				def.type='button';def.dataset.op='default';def.dataset.key=d.collectionKey;def.dataset.active=String(!!d.isDefault);
				def.setAttribute('aria-label',def.textContent+' · '+d.collectionName);
				def.disabled=offline||d.isDefault||d.available===false;
			}
			const toggle=make(row,'button','am-switch');toggle.type='button';toggle.dataset.op='enable';toggle.dataset.key=d.collectionKey;
			toggle.title=d.enabled!==false?t('仅关闭此分类，取消尚未写入的任务','Turn off only this collection and cancel pending tasks'):t('开启此分类','Enable this collection');
			toggle.setAttribute('role','switch');toggle.setAttribute('aria-label',d.collectionName);
			toggle.setAttribute('aria-checked',String(d.enabled!==false));toggle.disabled=offline||d.enabled===false&&d.available===false;
		}
		if(focused?.key)Array.from(rows.querySelectorAll('button')).find(n=>n.dataset.key===focused.key&&n.dataset.op===focused.op)?.focus({preventScroll:true});
		const labels={saved:['已保存','Saved'],queued:['排队中','Queued'],running:['正在收藏','Saving'],metadata_only:['仅题录','Citation only'],
			login_required:['等待登录','Sign in'],verification_required:['等待验证','Verify'],access_denied:['访问受限','Access denied'],
			cancelled:['已取消','Cancelled'],page_changed:['网页已变化','Page changed'],uncertain:['待核对','Check library'],unrecognized:['未识别文献','Unrecognized']};
		for(const task of data.recent||[]){
			const card=make(tasks,'article','am-task'),head=make(card,'div','am-head');
			const needsHelp=task.retried&&['unrecognized','failed'].includes(task.state);
			const status=make(head,'span','am-state',needsHelp?t('重试后仍失败，请手动处理','Retry failed. Check article'):t(...(labels[task.state]||['未保存','Not saved'])));status.dataset.saved=String(task.hasPDF);
			make(head,'span','am-site',({acs:'ACS',arxiv:'arXiv',sciencedirect:'ScienceDirect',cnki:t('知网','CNKI')})[task.site]||'');
			if(task.title)make(card,'div','am-paper',task.title).title=task.title;
			const foot=make(card,'div','am-foot');make(foot,'span','am-name',task.collectionName);
			if(task.hasPDF)make(foot,'span','am-pdf',t('本地 PDF','Local PDF'));
		}
		if(!tasks.childElementCount)make(tasks,'p','am-tip',t('收藏后可以在这里查看题录和 PDF 的保存结果。','Citation and PDF status will appear here.'));
		find('.am-end span').textContent=el.confirmAgent?t('断开并清空队列？','Clear the queue?'):t('新增分类请在 Zotero 中授权','Add collections in Zotero');
		btn('forget').hidden=btn('cancel').hidden=!el.confirmAgent;btn('disconnect').hidden=!!el.confirmAgent;
		btn('forget').textContent=t('确认断开','Disconnect');btn('cancel').textContent=t('取消','Cancel');
		btn('disconnect').textContent=t('断开连接','Disconnect');
	}
	function localizeMenu(){
		const labels={
			'.panel':['PaperLoop 阅读笔记','PaperLoop reading notes'],'.more':['设置','Settings'],'.close':['关闭','Close'],'.minimize':['收起','Minimize'],
			'.theme-toggle':['选择整体主题','Choose theme'],'.editor':['阅读笔记','Reading notes'],'.notebook-tabs':['笔记与图片','Notes and images'],
			'.panel-smaller':['缩小面板','Shrink panel'],'.panel-larger':['放大面板','Enlarge panel'],'.backup-close':['关闭备份','Close backups'],
			'.backups':['备份与恢复','Backup and restore'],'.query':['搜索分类','Search collections']
		};
		for(const [q,label] of Object.entries(labels)){
			const n=shadow.querySelector(q);if(!n)continue;
			n.setAttribute('aria-label',t(...label));if(n.hasAttribute('title'))n.title=t(...label);
		}
		for(const node of el.settings.querySelectorAll('select')){
			const heading=node.parentNode.querySelector('[data-zh]');if(heading)node.setAttribute('aria-label',heading.textContent);
		}
		const names={cowcat:'Cow cat',shiba:'Shiba',iris:'Iris',tide:'Tide',paper:'Paper',sage:'Sage',ink:'Ink',sakura:'Blossom',apricot:'Apricot',lagoon:'Lagoon'};
		if(lang==='en')shadow.querySelector('.theme-toggle').textContent=(names[el.theme.value]||'Theme')+'⌄';
		for(const o of el.theme.options)if(!o.dataset.zh&&names[o.value])o.textContent=t(Zotero.PaperLoopThemes.palettes[o.value].name,names[o.value]);
		[...el.theme.querySelectorAll('optgroup')].forEach((g,i)=>g.label=t(['小动物','自然','纸张'][i],['Animals','Nature','Paper'][i]));
		el.query.placeholder=t('搜索分类…','Search collections…');
		el.panel.lang=lang==='en'?'en':'zh-CN';
		const copy={
			'.panel-fit':['适应','Fit'],'.panel-size':['窗口','Size'],'.image-import':['添加图片','Add images'],'.backup-open':['备份','Backups'],
			'.backups h3':['备份与恢复','Backup and restore'],'.backups > p':['自动保留最近 20 个版本。恢复前也会备份当前内容。','The last 20 versions are kept. Your current draft is backed up before restoring.'],
			'.backup-now':['立即备份','Back up now'],'.backup-remote':['从 Zotero 载入','Load from Zotero'],
			'.font [value=hand]':['手写 · 楷体','Handwritten'],'.font [value=standard]':['标准 · 清晰','Standard'],
			'.language':['English','中文']
		};
		for(const [q,label] of Object.entries(copy)){const n=shadow.querySelector(q);if(n&&n.textContent!==t(...label))n.textContent=t(...label);}
		shadow.querySelector('.grip').title=t('拖动窗口','Drag to move');el.resize.title=t('调整窗口大小','Resize panel');
	}
	function renderAgent() {
		const button=el.agent;
		if(!button)return;
		const {phase,expiresAt}=el.agentStatus||{phase:'checking'};
		const mode=expiresAt&&expiresAt<=Date.now()?'off':phase;
		const labels={
			checking:['检查中','Checking'],paused:['已暂停','Paused'], off:['未开启','Off'],on:['已开启','On'],
			connecting:['连接中','Connecting'],running:['收藏中','Saving'],login:['等待登录','Sign in'],
			verification:['等待验证','Verify'],offline:['等待连接','Offline'],check_target:['检查分类','Check folder'],
			access_denied:['网站拒绝访问','Access denied'],storage_failed:['存储不可用','Storage error'],
			unavailable:['检查连接','Unavailable']
		};
		const label=t(...(labels[mode]||labels.unavailable));
		const until=mode!=='off'&&expiresAt?new Date(expiresAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
		const caption='Agent · '+label+(until&&mode==='on'?' · '+until+t(' 到期',' end'):'');
		if(button.textContent!==caption)button.textContent=caption;
		button.dataset.phase=mode;
		button.title=mode==='off'?t('打开 Agent 菜单','Open the Agent menu'):
			mode==='access_denied'?t('请打开论文页，检查网络和访问权限。恢复访问后可让 Agent 继续原任务。','Open the article and check your network and access rights, then ask Agent to resume the task.'):
			mode==='storage_failed'?t('请检查浏览器本地存储和配置路径是否可写，再重新加载 PaperLoop 扩展。','Check browser storage and profile folder permissions, then reload the PaperLoop extension.'):
			t('打开 Agent 收藏设置，查看状态或关闭授权','View status or disconnect Agent');
		button.setAttribute('aria-label',caption+' · '+button.title);
	}
	async function refreshAgent(){
		if(!host||document.hidden||el.agentPending||!el.agent)return;
		const view=el;view.agentPending=true;
		try{
			const result=await browser.runtime.sendMessage({type:'paperloop-agent-indicator',command:'status'});
			view.agentStatus=result?.phase?result:{phase:'unavailable'};
		}catch(_){view.agentStatus={phase:'unavailable'};}
		finally{view.agentPending=false;if(el===view){renderAgent();if(!view.agentMenu?.hidden)queryAgentMenu();}}
	}
	function render() {
		if (!host) return;
		renderAgent();
		el.title.textContent = state.title || document.title || t('当前网页','Current page');
		el.meta.textContent = state.translatorLabel || state.translatorName || new URL(state.documentKey).hostname;
		// Folder icon and chevron come from CSS so the path can ellipsize on its own.
		const targetLabel = document.createElement('span');
		targetLabel.textContent = state.selectedTarget && (state.selectedTarget.path || state.selectedTarget.name) || t('选择保存分类','Choose collection');
		el.target.replaceChildren(targetLabel); el.target.title = targetLabel.textContent;
		el.save.textContent = saving ? t('保存中…','Saving…') : t('保存到 Zotero','Save to Zotero');
		el.save.disabled = initializing || !draftReadable || saving || imagesBusy || importing || restoring || !state.selectedTarget || !!remoteConflict;
		el.target.disabled = initializing || saving || imagesBusy || restoring;
		el.editor.contentEditable = initializing || !draftReadable || (saving&&!autoSaving) || imagesBusy || restoring ? 'false' : 'true';
		el.conflict.hidden = !remoteConflict;
		el.panel.dataset.font = appearance.font;
		el.font.value = appearance.font;
		el.theme.value=appearance.theme||'cowcat';el.mode.value=appearance.mode||'light';el.art.value=appearance.art||'ink';Zotero.PaperLoopThemes.apply(shadow,appearance);
		el.minimizeMode.value=appearance.minimizeMode||'pet';el.pet.value=appearance.pet||'theme';
		el.pet.disabled=appearance.minimizeMode==='ribbon';
		el.mini.title=t('点击展开笔记 · 拖动调整位置','Click to open notes · Drag to move');
		el.mini.setAttribute('aria-label',el.mini.title);
		el.literature.checked = state.autoDisplayCategories ? state.autoDisplayCategories.literature !== false : true;
		el.webpage.checked = state.autoDisplayCategories ? state.autoDisplayCategories.webpage !== false : true;
		el.panel.hidden = !!state.minimized; el.mini.hidden = !state.minimized;
		for (const node of shadow.querySelectorAll('[data-zh]')) node.textContent = t(node.dataset.zh,node.dataset.en);
		localizeMenu();
		el.editor.dataset.placeholder = t('记下这一页值得留下的想法…\n截图：Win + Shift + S，然后在这里 Ctrl + V\n本地图片：点“添加图片”，或拖入面板\n网页图片：右键 → 添加到 PaperLoop\n最后点“保存到 Zotero”，图文一起保存','Keep an idea worth returning to…\nScreenshot: Win + Shift + S, then Ctrl + V here\nLocal images: Add images, or drop into the panel\nWeb images: right-click → Add to PaperLoop\nSave to Zotero to keep both text and images');
		imageCount(pendingCount,savedImageCount);if(gallery)gallery.controls();
		if(flow)flow.update();
		for(const button of shadow.querySelectorAll('.image-import,.backup-now,.backup-remote,.backup-row button'))button.disabled=initializing||!draftReadable||saving||imagesBusy||importing||restoring;
	}
	function persist() {
		clearTimeout(draftTimer);
		// An unread draft must not be replaced by the temporary empty editor,
		// including when the panel closes or its storage read fails.
		if (!host || !state || initializing || !draftReadable) return writes;
		const token = generation, key = DRAFT + state.documentKey;
		const libraryID=state.selectedTarget?.libraryID||state.draftLibraryID;
		const targetID=state.selectedTarget?.targetID||state.draftTargetID;
		const value = {html:serialize(),baseHTML,dirty,reviewRestore,libraryID,targetID,removedImages:flow?flow.excludedIDs():[],imageNames:flow?flow.pendingNames():{},updatedAt:Date.now()};
		draft(t('保存草稿…','Saving draft…'),'pending');
		const backupPayload={action:'backup',documentKey:state.documentKey,targetID:state.selectedTarget?.targetID,...value,...backupIdentity()};
		const slots={[key]:value};if(libraryID)slots[libraryDraftKey(state.documentKey,libraryID)]=value;
		// Local durability must not queue behind a slow remote image backup.
		writes = writes.catch(() => {}).then(() => browser.storage.local.set(slots));
		writes.then(async()=>{
			try{await api.paperLoopNotebook(backupPayload);}catch(e){if(valid(token))message(t('草稿已保存，自动备份暂未成功：','Draft saved; automatic backup failed: ')+errorText(e),'error');}
		}).catch(()=>{});
		writes.then(() => { if (valid(token)) draft(dirty ? t('草稿已存本机','Draft saved locally') : t('已与 Zotero 同步','Synced with Zotero'), dirty ? 'pending' : 'synced'); }, () => {
			if (valid(token)) { draft(t('草稿未存，请复制备份','Draft not saved; copy a backup'),'error'); message(t('本机草稿保存失败，可在 ··· 中复制笔记备份','Local draft failed. Copy a backup from ···.'),'error'); }
		});
		return writes;
	}
	function changed() {
		if(initializing||!draftReadable)return;
		editRevision++;
		if(flow){flow.extract();flow.update();}
		dirty = !equivalent(serialize(),baseHTML) || !!flow?.hasDraftChanges() || pendingCount>0;
		if(gallery)gallery.setSaved(allImages());
		draft(t('尚未写入 Zotero','Not yet saved to Zotero'),'pending');
		clearTimeout(draftTimer); draftTimer = setTimeout(persist,180);
		scheduleAutoSave();
	}
	async function hydrate(token=generation) {
		if(!state.selectedTarget)return;
		if(flow)flow.extract();const nodes=allImages();
		for (const node of nodes) {
			if (!valid(token)) return;
			if (node.hasAttribute('src')) continue;
			try {
				const result = await api.paperLoopNotebook(params({action:'image',imageKey:node.dataset.attachmentKey}));
				if (valid(token) && node.isConnected && /^data:image\/(png|jpeg|gif|webp);base64,/.test(result.dataURI)) node.src = result.dataURI;
			} catch (e) { if (valid(token) && node.isConnected) node.title = errorText(e); }
		}
		if(valid(token)&&gallery)gallery.setSaved(allImages());
	}
	function loadHTML(html) {
		shellHTML = html || EMPTY;
		el.editor.innerHTML = parts(shellHTML).content || '<p></p>';
		if(flow)flow.reset();
		savedHTML = serialize();
		if(gallery)gallery.setSaved(allImages());
		hydrate().catch(Zotero.logError);
	}
	function reconcile(remote) {
		const local=serialize();
		const result=dirty?Zotero.PaperLoopSync.merge(clean(baseHTML),clean(local),clean(remote.noteHTML)):{ok:true,html:remote.noteHTML};
		if(!result.ok){remoteConflict=remote;return false;}
		if(!equivalent(local,result.html))loadHTML(result.html);
		baseHTML=remote.noteHTML;shellHTML=remote.noteHTML;
		dirty=!equivalent(serialize(),baseHTML)||flow.hasDraftChanges();remoteConflict=null;
		return true;
	}
	async function refresh(force=false) {
		if (!host || !draftReadable || !state.selectedTarget || saving || restoring || composing || reviewRestore || importing || gallery?.renameEditor || (!force && (document.hidden || imagesBusy))) return;
		if (refreshJob && refreshJob.token === generation) return refreshJob.promise;
		const token = generation, epoch=syncEpoch, targetID = state.selectedTarget.targetID;
		const promise = (async () => {
			try {
				const remote = await api.paperLoopGetDocumentState(params());
				if (!valid(token) || epoch!==syncEpoch || state.selectedTarget.targetID !== targetID || saving) return;
				state.remote = remote;
				// Keep the article identity current (SPA metadata can arrive late).
				if (currentKey() === state.documentKey) state.fingerprint = fingerprint();
				if (remote.status === 'existing' && remote.noteHTML) {
					reconcile(remote);
					if (remoteConflict) message(t('同一处内容被两端修改，请选择保留哪一版；两版均会备份','Both sides edited the same content. Choose a version; both are backed up.'),'error');
					else message(dirty?t('修改待同步到同一篇 Zotero 笔记','Changes waiting to sync to the same Zotero note'):t('已与 Zotero 同步','Synced with Zotero'),'ready');
				} else {
					message(remote.status === 'deleted' ? t('原条目在回收站，保存将重新关联','The item is in the trash. Save to reconnect.') : t('确认分类后，即可收藏这页并保存笔记','Choose a collection, then save this page and note.'));
				}
				render(); await persist();hydrate(token).catch(Zotero.logError);gallery.retryThumbnails();scheduleAutoSave();
			} catch (e) { if (valid(token) && epoch===syncEpoch) message(errorText(e),'error'); }
		})();
		refreshJob = {token,promise};
		try { return await promise; } finally { if (refreshJob && refreshJob.promise === promise) refreshJob = null; }
	}
	function tick() {
		if (!host || !state) return;
		refreshAgent();
		if (currentKey() !== state.documentKey) { followURL().catch(Zotero.logError); return; }
		// A "saving" image seen in the pending list (e.g. saved from another tab)
		// marks the gallery busy; poll until that save is no longer reported.
		if (imagesBusy && !saving && !importing && !restoring) { pendingImages().catch(Zotero.logError); return; }
		refresh();
	}
	async function loadRemote() {
		if (!remoteConflict || saving || imagesBusy) return;
		invalidateSync();
		const token=generation, remote=remoteConflict;
		await backupConflict(remote);
		if (!valid(token)) return;
		flow.restoreDraft([],{});baseHTML=remote.noteHTML; loadHTML(baseHTML); dirty=false; remoteConflict=null; render(); await persist();
		message(t('已载入最新笔记；原草稿可在 ··· 中恢复','Latest note loaded; recover your draft from ···.'),'ready');
	}
	async function backupConflict(remote){
		const key=state.documentKey,backup={html:serialize(),baseHTML,removedImages:flow.excludedIDs(),imageNames:flow.pendingNames(),updatedAt:Date.now()};
		const historyKey='paperloop:conflicts:v1:'+key,stored=await browser.storage.local.get(historyKey);
		const history=[...(stored[historyKey]||[]),{...backup,remoteHTML:remote.noteHTML,targetID:state.selectedTarget?.targetID}].slice(-10);
		await browser.storage.local.set({['paperloop:recovery:v1:'+key]:backup,[historyKey]:history});
		await checkpoint();
	}
	async function keepLocal(){
		if(!remoteConflict||saving||imagesBusy)return;
		const token=generation,remote=remoteConflict;invalidateSync();await backupConflict(remote);if(!valid(token))return;
		baseHTML=remote.noteHTML;remoteConflict=null;dirty=true;render();await sidebar.save();
	}
	async function withRestore(action){
		if(!host||initializing||!draftReadable||saving||imagesBusy||importing||restoring)return;const token=generation;restoring=true;clearTimeout(autoSaveTimer);render();
		try{return await action();}finally{if(valid(token)){restoring=false;render();}}
	}
	const restoreDraft=()=>withRestore(restoreDraftContent);
	const restoreVersion=id=>withRestore(()=>restoreVersionContent(id));
	const restoreFromZotero=()=>withRestore(restoreFromZoteroContent);
	async function restoreDraftContent() {
		if(saving||imagesBusy)return;
		invalidateSync();
		const token=generation, key='paperloop:recovery:v1:'+state.documentKey;
		const stored=await browser.storage.local.get(key);
		if(!valid(token))return;
		if(!stored[key]){message(t('没有待恢复的草稿','No recovery draft available'));return;}
		clearTimeout(autoSaveTimer);reviewRestore=true;flow.restoreDraft(stored[key].removedImages,stored[key].imageNames);loadHTML(stored[key].html); dirty=true; remoteConflict=null; render(); await persist();
		message(t('已恢复草稿；保存将替换当前 Zotero 内容，请先检查','Draft recovered. Review before replacing the Zotero note.'),'error');
	}
	async function checkpoint(protectID){
		await writes.catch(()=>{});if(!host)return;
		return api.paperLoopNotebook(params({action:'backup',force:true,protectID,html:serialize(),baseHTML,removedImages:flow.excludedIDs(),imageNames:flow.pendingNames(),...backupIdentity()}));
	}
	async function showBackups(){
		if(!host)return;const token=generation;el.backups.hidden=false;el.settings.hidden=true;el.picker.hidden=true;el['backup-list'].textContent=t('读取备份…','Loading backups…');
		try{await writes.catch(()=>{});const list=await api.paperLoopNotebook(params({action:'backups'}));if(!valid(token))return;el['backup-list'].replaceChildren();
			for(const row of list){const item=document.createElement('div');item.className='backup-row';const label=document.createElement('div');const date=document.createElement('strong');date.textContent=new Date(row.updatedAt).toLocaleString();const preview=document.createElement('p');preview.textContent=row.preview||t('图片笔记','Image note');label.append(date,preview);const button=document.createElement('button');button.type='button';button.textContent=t('恢复','Restore');button.onclick=()=>restoreVersion(row.id).catch(e=>message(errorText(e),'error'));item.append(label,button);el['backup-list'].append(item);}
			if(!list.length)el['backup-list'].textContent=t('还没有本机备份。可以从 Zotero 载入已保存的笔记。','No local backups yet. Load your saved note from Zotero.');
			const legacyKey='paperloop:recovery:v1:'+state.documentKey,legacy=await browser.storage.local.get(legacyKey);if(valid(token)&&legacy[legacyKey]){const button=document.createElement('button');button.textContent=t('恢复最近一次冲突草稿','Recover last conflict draft');button.onclick=()=>restoreDraft().then(()=>{if(valid(token))el.backups.hidden=true;}).catch(e=>message(errorText(e),'error'));el['backup-list'].append(button);}
		}catch(e){if(valid(token))el['backup-list'].textContent=errorText(e);}
	}
	async function restoreVersionContent(id){
		if(saving||imagesBusy||importing)return;const token=generation;await checkpoint(id);if(!valid(token))return;
		const backup=await api.paperLoopNotebook(params({action:'restore-backup',id,currentHTML:serialize()}));if(!valid(token))return;
		invalidateSync();clearTimeout(autoSaveTimer);reviewRestore=true;flow.restoreDraft(backup.removedImages,backup.imageNames);
		const part=parts(backup.html);
		for(const replay of backup.replayedImages||[]){
			if(!/^[A-Z0-9]{8}$/.test(replay.imageKey))continue;
			for(const node of part.root.querySelectorAll('.pl-ref-'+replay.imageKey)){node.classList.remove('pl-ref-'+replay.imageKey);node.classList.add('pl-ref-'+replay.id);}
			for(const img of part.root.querySelectorAll(`img[data-attachment-key="${replay.imageKey}"]`)){
				const wrapper=img.parentElement,heading=wrapper?.previousElementSibling;
				img.remove();if(wrapper?.tagName==='P'&&!wrapper.textContent.trim()&&!wrapper.children.length){if(heading?.classList.contains('paperloop-figure-title'))heading.remove();wrapper.remove();}
			}
		}
		for(const image of backup.savedImages||(backup.savedKeys||[]).map(imageKey=>({imageKey}))){
			const key=image.imageKey;if(!/^[A-Z0-9]{8}$/.test(key)||part.root.querySelector(`img[data-attachment-key="${key}"]`))continue;
			const img=document.createElement('img');img.dataset.attachmentKey=key;img.alt=image.caption||'';
			const width=Number(image.width),height=Number(image.height);
			if(width>0&&width<=12000){const shown=Math.min(640,width);img.width=shown;if(height>0&&height<=12000)img.height=Math.max(1,Math.round(height*shown/width));}
			part.root.append(img);
		}
		loadHTML(part.header+part.root.innerHTML);dirty=true;remoteConflict=null;el.backups.hidden=true;await pendingImages();render();await persist();
		message(t('已恢复本机备份；检查后点击“保存到 Zotero”','Backup restored. Review it, then save to Zotero.'),'ready');
	}
	async function restoreFromZoteroContent(){
		if(saving||imagesBusy||importing||!state.selectedTarget)return;const token=generation;
		const remote=await api.paperLoopGetDocumentState(params());if(!valid(token))return;
		if(remote.status!=='existing'||!remote.noteHTML)throw new Error(t('当前分类中还没有这篇文献的已保存笔记','No saved note for this page in the selected library.'));
		await checkpoint();if(!valid(token))return;invalidateSync();reviewRestore=false;flow.restoreDraft([],{});state.remote=remote;baseHTML=remote.noteHTML;loadHTML(baseHTML);dirty=false;remoteConflict=null;el.backups.hidden=true;render();await persist();
		message(t('已从 Zotero 恢复笔记与已保存图片','Recovered the note and saved images from Zotero.'),'ready');
	}
	async function importFiles(input){
		if(initializing||!draftReadable||importing||saving||imagesBusy||restoring)return;const files=[...input];if(!files.length)return;
		if(files.some(f=>!/^image\/(png|jpeg|gif|webp)$/i.test(f.type))){message(t('请选择 PNG、JPEG、GIF 或 WebP 图片','Choose PNG, JPEG, GIF or WebP images.'),'error');return;}
		if(files.length>12||files.some(f=>f.size>12*1024*1024)){message(t('每次最多 12 张图片，每张不超过 12 MB','Choose up to 12 images, at most 12 MB each.'),'error');return;}
		const token=generation;importing=true;render();let count=0;
		try{for(const file of files){const dataURI=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(file);});if(!valid(token))return;await api.paperLoopNotebook(params({action:'import-image',dataURI,name:file.name||'截图'}));count++;}
			if(valid(token))message(t(`已添加 ${count} 张图片，可继续写笔记并关联段落`,`Added ${count} images. Continue writing or link them to a paragraph.`),'ready');
		}catch(e){if(valid(token))message(errorText(e),'error');}
		finally{if(valid(token)){importing=false;await pendingImages();flow.ensureEditable();changed();render();}}
	}
	async function selectTarget(target) {
		if(initializing||saving||imagesBusy)return;
		if(dirty && state.selectedTarget && target.libraryID !== state.selectedTarget.libraryID){message(t('请先保存或备份当前草稿，再切换文库','Save or back up your draft before switching libraries.'),'error');return;}
		const token=generation;
		invalidateSync();
		try {
			const switching=state.selectedTarget&&target.libraryID!==state.selectedTarget.libraryID;
			let storedDraft;
			if(switching){initializing=true;render();await writes.catch(()=>{});const key=libraryDraftKey(state.documentKey,target.libraryID);storedDraft=(await browser.storage.local.get(key))[key];if(!valid(token))return;}
			const result=await api.paperLoopSetTarget({targetID:target.targetID});
			if(!valid(token))return;
			if(switching){baseHTML=storedDraft?.baseHTML||'';flow.restoreDraft(storedDraft?.removedImages,storedDraft?.imageNames);loadHTML(storedDraft?.html||EMPTY);dirty=!!storedDraft?.dirty;reviewRestore=!!storedDraft?.reviewRestore;remoteConflict=null;}
			state.selectedTarget=result.target||target;state.draftLibraryID=state.selectedTarget.libraryID;state.draftTargetID=state.selectedTarget.targetID; el.picker.hidden=true; render(); await refresh(true);
		}catch(e){if(valid(token))message(errorText(e),'error');}
		finally{if(valid(token)){initializing=false;render();scheduleAutoSave();}}
	}
	function results() {
		el.results.replaceChildren();
		const query=el.query.value.toLocaleLowerCase();
		for(const target of targets.filter(x=>(x.path||x.name).toLocaleLowerCase().includes(query))){
			const b=document.createElement('button');b.type='button';b.className='result';b.textContent=target.path||target.name;
			b.onclick=()=>selectTarget(target);el.results.append(b);
		}
		if(!el.results.childElementCount)el.results.textContent=t('没有可用分类','No collections found');
	}
	async function loadTargets() {
		const token=generation;
		try{
			const result=await api.paperLoopGetCollections({});
			if(!valid(token))return;
			targets=result.targets||[];
			if(state.draftLibraryID){
				state.selectedTarget=targets.find(x=>x.libraryID===state.draftLibraryID&&x.targetID===state.draftTargetID)||targets.find(x=>x.libraryID===state.draftLibraryID)||null;
			}else if(!state.selectedTarget)state.selectedTarget=targets.find(x=>x.targetID===result.selectedTargetID)||null;
			results();render();await refresh(true);
		}catch(e){if(valid(token))message(errorText(e),'error');}
	}
	async function pendingImages() {
		if(!host)return;
		const token=generation, read=++pendingRead;
		try{
			const list=await api.paperLoopNotebook(params({action:'pending'}));
			if(!valid(token)||read!==pendingRead)return;
			gallery.setPending(list);
			const mapping=await api.paperLoopNotebook(params({action:'image-map'}));
			if(!valid(token)||read!==pendingRead)return;flow.setMap(mapping);gallery.setPending(list);gallery.setSaved(allImages());
		}catch(e){if(valid(token))message(errorText(e),'error');}
	}
	function imageCount(pending,saved){
		pendingCount=pending;savedImageCount=saved;if(!host||!el['tab-images'])return;
		el['tab-images'].textContent=t('图片','Images')+' '+(pending+saved);
		el['tab-images'].dataset.pending=String(pending>0);
		el['tab-images'].title=pending?t(`${pending} 张待保存到 Zotero`,`${pending} images not yet saved to Zotero`):t('查看所有图片','View all images');
		el['tab-notes'].textContent=t('笔记','Notes')+(dirty?' ·':'');
	}
	function setView(view,focus=false){
		activeView=view==='images'?'images':'notes';if(!host)return;
		el.panel.dataset.view=activeView;
		el.content.hidden=false;el['media-area'].hidden=false;el.footer.hidden=false;
		if(view==='images')el['media-area'].scrollIntoView({block:'nearest'});
		for(const name of ['notes','images']){const tab=el['tab-'+name];tab.setAttribute('aria-selected',String(name===activeView));tab.tabIndex=name===activeView?0:-1;}
		if(focus)el['tab-'+activeView].focus();
	}
	async function preferences() {
		if(!prefPromise)prefPromise=browser.storage.local.get([APPEARANCE,'paperloop:language:v1']).then(s=>{
			appearance={...appearance,...s[APPEARANCE]};lang=s['paperloop:language:v1']==='en'?'en':'zh';
			appearance.font=appearance.font==='hand'?'hand':'standard';
			if(!Zotero.PaperLoopThemes.arts.includes(appearance.art))appearance.art='ink';
			appearance.theme=Zotero.PaperLoopThemes.resolve(appearance.theme);
			appearance.minimizeMode=appearance.minimizeMode==='ribbon'?'ribbon':'pet';
			if(!['theme','cowcat','shiba'].includes(appearance.pet))appearance.pet='theme';
			if(!['light','dark','auto'].includes(appearance.mode))appearance.mode='light';
		}).catch(Zotero.logError);
		return prefPromise;
	}
	function geometry() {
		if(!host)return;
		const gap=8,w=Math.min(Math.max(240,Number(appearance.width)||480),Math.max(120,innerWidth-gap*2)),h=Math.min(Math.max(260,Number(appearance.height)||760),Math.max(180,innerHeight-gap*2));
		let left=appearance.left===null?innerWidth-w-24:Number(appearance.left)||0,top=Number(appearance.top)||24;
		left=Math.max(gap,Math.min(left,innerWidth-w-gap));top=Math.max(gap,Math.min(top,innerHeight-h-gap));
		Object.assign(host.style,{left:left+'px',top:top+'px',width:w+'px',height:h+'px'});
		el.panel.dataset.compact=String(w<370);
		if(state.minimized){
			const pet=appearance.minimizeMode!=='ribbon',mw=pet?104:34,mh=112;
			const x=Number.isFinite(appearance.petLeft)?appearance.petLeft:innerWidth-mw-24;
			const y=Number.isFinite(appearance.petTop)?appearance.petTop:top;
			Object.assign(host.style,{left:Math.max(gap,Math.min(pet?x:(left+w/2<innerWidth/2?gap:innerWidth-mw-gap),innerWidth-mw-gap))+'px',top:Math.max(gap,Math.min(y,innerHeight-mh-gap))+'px',width:mw+'px',height:mh+'px'});
		}
	}
	function persistGeometry(){clearTimeout(geometryTimer);geometryTimer=setTimeout(()=>browser.storage.local.set({[APPEARANCE]:appearance}).catch(Zotero.logError),120);}
	function resizePanel(factor){const r=host.getBoundingClientRect();appearance.width=Math.max(280,Math.min(innerWidth-16,r.width*factor));appearance.height=Math.max(320,Math.min(innerHeight-16,r.height*factor));geometry();persistGeometry();}
	function drag(handle, mode) {
		handle.onpointerdown=e=>{
			if(e.button!==0||e.target.closest('button'))return;
			e.preventDefault();const rect=host.getBoundingClientRect(),startX=e.clientX,startY=e.clientY;let moved=false;
			handle.setPointerCapture(e.pointerId);
			const move=v=>{
				const dx=v.clientX-startX,dy=v.clientY-startY;if(Math.abs(dx)+Math.abs(dy)>4)moved=true;
				if(mode==='resize'){appearance.width=Math.max(320,rect.width+dx);appearance.height=Math.max(360,rect.height+dy);}
				else if(mode==='mini'){appearance.petTop=Math.max(8,Math.min(rect.top+dy,innerHeight-120));appearance.petLeft=Math.max(8,Math.min(rect.left+dx,innerWidth-rect.width-8));}
				else{appearance.top=Math.max(8,rect.top+dy);if(mode!=='mini')appearance.left=Math.max(8,rect.left+dx);}
				geometry();
			};
			const end=()=>{
				handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',cancel);
				if(mode==='mini'&&!moved)setMinimized(false);
				const r=host.getBoundingClientRect();if(mode!=='mini'){appearance.left=r.left;appearance.top=r.top;appearance.width=r.width;appearance.height=r.height;}
				persistGeometry();
			};
			const cancel=()=>{moved=true;end();};
			handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end,{once:true});handle.addEventListener('pointercancel',cancel,{once:true});
		};
	}
	function setMinimized(value){state.minimized=value;render();geometry();(value?el.mini:shadow.querySelector('.minimize')).focus({preventScroll:true});api.paperLoopSetMinimized(value).catch(Zotero.logError);}
	function create() {
		host=document.createElement('div');host.setAttribute('data-paperloop-sidebar-host','');
		host.style.cssText='all:initial;position:fixed;z-index:2147483646;display:block;color-scheme:light;';
		shadow=host.attachShadow({mode:'closed'});
		shadow.innerHTML=`<style>
		:host{all:initial} *{box-sizing:border-box} [hidden]{display:none!important} button,input,select{font:inherit} button{cursor:pointer;color:inherit} button:disabled{opacity:.45;cursor:default}
		button:focus-visible,input:focus-visible,select:focus-visible,[tabindex]:focus-visible{outline:2px solid #638573;outline-offset:3px} button{border:0;background:none;border-radius:6px} button:hover{background:#edf0e8} a{color:#466653}
		.panel{height:100%;display:flex;flex-direction:column;overflow:hidden;position:relative;background:#fbfbf7;color:#303a33;border:1px solid #e1e5da;border-radius:14px;box-shadow:0 16px 55px #16231a20,0 2px 6px #16231a0c;font:13px/1.5 'Segoe UI','Microsoft YaHei',sans-serif}
		.bar{display:flex;align-items:center;gap:4px;padding:13px 15px 8px;cursor:grab;touch-action:none;user-select:none}.grip{color:#a8afa5;font-size:16px;padding:0 5px 0 1px}.brand{font:20px/1.4 'Segoe Print',cursive;letter-spacing:-.8px;flex:1;color:#3d5947}.icon{font:20px/1 'Segoe UI',sans-serif;width:28px;height:28px;color:#778174}.icon:hover{color:#303a33}
		.context{padding:7px 23px 15px;border-bottom:1px solid #e6e9df}.meta{font-size:10px;color:#8c9589;margin-bottom:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.title{margin:0;font-size:14px;line-height:1.65;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.target{display:block;margin:8px 0 -3px -5px;padding:4px 5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;font-size:11px;color:#687862}
		.content{flex:1;overflow:auto;overscroll-behavior:contain;padding:19px 23px}.label{font-size:10px;letter-spacing:1.5px;color:#929c8d;margin-bottom:16px}.editor{outline:0;min-height:180px;overflow-wrap:anywhere;font:19px/1.9 KaiTi,STKaiti,'Segoe Print',cursive;color:#364338}.panel[data-font=standard] .editor{font:15px/1.85 'Segoe UI','Microsoft YaHei',sans-serif}.editor p{margin:0 0 14px}.editor img{display:block;max-width:100%;height:auto;min-height:40px;border-radius:5px;background:#edf0e7;cursor:zoom-in;margin:10px 0}.editor h1,.editor h2,.editor h3{font-size:1.12em;line-height:1.65}.editor a{font-size:.8em;text-decoration:none;border-bottom:1px solid #ced7c7}.editor blockquote{margin:12px 0;border-left:2px solid #b4c3aa;padding-left:12px}.editor table{max-width:100%;border-collapse:collapse}.editor td,.editor th{border:1px solid #dce1d4;padding:5px}.editor pre{white-space:pre-wrap}.editor ul,.editor ol{padding-left:24px}
		.editor .paperloop-image-caption,.editor .paperloop-image-source{font:11px/1.65 'Segoe UI','Microsoft YaHei',sans-serif;color:#85927c;margin:5px 0}.editor .paperloop-image-source{margin-bottom:20px}.editor .paperloop-image-source a{font-size:inherit}.content{scrollbar-width:thin;scrollbar-color:#ced7c7 transparent}
		.status{font-size:10px;color:#85917e;line-height:1.6;padding:6px 23px 0;overflow-wrap:anywhere}.status:before{content:'·';font-weight:700;margin-right:5px}.status[data-kind=error]{color:#a5614e}.status[data-kind=ready]{color:#68815e}.footer{padding:10px 23px 18px;display:flex;align-items:center;gap:8px}.draft{font-size:10px;color:#99a18f;flex:1}.save{background:#48684f;color:#fff;border-radius:7px;padding:10px 15px;font-size:12px;white-space:nowrap}.save:hover{background:#3e5b44}
		.settings,.picker{background:#f3f5ed;border-bottom:1px solid #e1e6d9;padding:12px 23px;max-height:260px;overflow:auto;font-size:12px}.settings label{display:flex;align-items:center;justify-content:space-between;margin:6px 0;gap:12px}.settings select{max-width:145px;background:#fbfbf7;border:1px solid #d9dfd1;padding:4px;border-radius:5px}.settings input{accent-color:#597853}.hint{font-size:10px;color:#8c9685;margin:9px 0}.actions{display:flex;gap:6px;flex-wrap:wrap}.actions button{font-size:10px;padding:4px 5px;color:#687d5e}.query{width:100%;background:#fbfbf7;border:1px solid #d9dfd1;border-radius:5px;padding:7px;outline-color:#638573}.results{margin-top:7px;max-height:145px;overflow:auto}.result{display:block;padding:7px 2px;text-align:left;width:100%;font-size:11px;color:#536748}.conflict{font-size:11px;background:#f7efe7;color:#945e48;padding:9px 23px}.conflict button{text-decoration:underline;padding:0 4px}
		.pending{border-bottom:1px solid #e1e6d9;padding:10px 23px;max-height:185px;overflow:auto}.pending-card{display:flex;gap:10px;align-items:center;padding:5px 0}.pending-card img{width:64px;height:50px;object-fit:cover;border-radius:4px;background:#e9eee3}.pending-card p{margin:0 0 3px;font-size:11px;max-height:48px;overflow:auto;overflow-wrap:anywhere}.pending-card button{font-size:10px;color:#507044;padding:3px 6px}.warning{color:#a5614e}.resize{position:absolute;right:2px;bottom:3px;width:16px;height:16px;cursor:nwse-resize;touch-action:none;color:#b2bba8;user-select:none}.mini{height:112px;width:34px;background:#fbfbf7;color:#597451;border:1px solid #dce3d3;border-radius:9px;box-shadow:0 4px 20px #24361c18;writing-mode:vertical-rl;text-align:center;font:13px/32px 'Segoe Print',cursive;cursor:grab;touch-action:none;user-select:none}
		.viewer{position:absolute;inset:0;background:#fbfbf7f7;padding:15px;display:flex;flex-direction:column;gap:10px;z-index:2}.viewer img{width:100%;height:0;flex:1;object-fit:contain}.viewer div{display:flex;justify-content:space-between;gap:10px}.viewer a,.viewer button{font-size:12px;padding:5px}
		.notebook-tabs{display:flex;gap:22px;padding:0 23px;border-bottom:1px solid #e6e9df;flex-shrink:0}.notebook-tabs button{position:relative;padding:12px 0 10px;font-size:11px;color:#a0a995;border-radius:0}.notebook-tabs button:hover{background:none;color:#58734c}.notebook-tabs button[aria-selected=true]{color:#4e6c42}.notebook-tabs button[aria-selected=true]:after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:2px;background:#779768;border-radius:3px}.tab-images[data-pending=true]:before{content:'';position:absolute;width:4px;height:4px;border-radius:50%;background:#95a984;right:-8px;top:13px}.panel[data-view=images]>.status{padding:0 23px 12px}.media-empty-hint{white-space:pre-line}
		.footer .save-info{display:flex;flex:1;flex-direction:column;min-width:0;gap:3px;align-items:flex-start}
		.footer .save-info .draft{max-width:100%;overflow-wrap:anywhere}
		.footer .agent-status{display:flex;align-items:center;gap:7px;padding:2px 0;max-width:100%;text-align:left;font:500 11px/1.45 var(--sans);color:var(--text);background:transparent}
		.footer .agent-status::before{content:'';width:8px;height:8px;flex:none;border-radius:50%;background:#bd7a14}
		.footer .agent-status::after{content:'›';color:var(--muted)}
		.footer .agent-status:is([data-phase=off],[data-phase=checking])::before{background:transparent;border:1.3px solid var(--muted)}
		.footer .agent-status:is([data-phase=on],[data-phase=running])::before{background:#21946c;box-shadow:0 0 0 2px #21946c1a}
		.footer .agent-status:hover{text-decoration:underline;text-underline-offset:3px}
		</style><section class="panel" role="region" aria-label="PaperLoop 阅读笔记">
		<div class="bar"><span class="grip" title="拖动窗口" aria-hidden="true"></span><span class="brand">Paper<b>Loop</b></span><button class="theme-toggle" aria-label="选择整体主题">奶牛猫⌄</button><button class="icon more" aria-label="设置" title="设置">···</button><button class="icon minimize" aria-label="收起" title="收起">−</button><button class="icon close" aria-label="关闭" title="关闭">×</button></div>
		<div class="context"><img class="theme-photo" alt="" aria-hidden="true"><div class="meta"></div><h2 class="title"></h2><button class="target" title="选择分类"></button></div>
		<div class="settings" hidden><label><span data-zh="笔记字体" data-en="Note font"></span><select class="font" aria-label="笔记字体"><option value="hand">手写 · 楷体</option><option value="standard">标准 · 清晰</option></select></label><label><span data-zh="自动显示 · 文献" data-en="Auto-open · Literature"></span><input type="checkbox" class="literature"></label><label><span data-zh="自动显示 · 网页" data-en="Auto-open · Webpages"></span><input type="checkbox" class="webpage"></label><p class="hint" data-zh="搜索列表仍保持手动打开。图片可通过网页右键保存。" data-en="Search lists stay manual. Right-click webpage images to save."></p><div class="actions"><button class="refresh" data-zh="刷新笔记" data-en="Refresh"></button><button class="reset" data-zh="复位窗口" data-en="Reset position"></button><button class="copy" data-zh="复制备份" data-en="Copy backup"></button><button class="recover" data-zh="恢复草稿" data-en="Recover draft"></button><button class="language">EN / 中</button></div></div>
		<div class="picker" hidden><input class="query" placeholder="搜索分类…" aria-label="搜索分类"><div class="results"></div></div>
		<div class="conflict" hidden><span data-zh="同一处内容被两端修改。" data-en="The same content was edited on both sides."></span><button class="local" data-zh="保留浏览器修改" data-en="Keep browser changes"></button><button class="remote" data-zh="使用 Zotero 修改" data-en="Use Zotero changes"></button></div>
		<div class="notebook-tabs" role="tablist" aria-label="笔记与图片"><button class="tab-notes" id="pl-tab-notes" role="tab" aria-controls="pl-notes" aria-selected="true">笔记</button><button class="tab-images" id="pl-tab-images" role="tab" aria-controls="pl-images" aria-selected="false" tabindex="-1">图片 0</button></div>
		<div class="content" id="pl-notes" role="tabpanel" aria-labelledby="pl-tab-notes"><div class="label" data-zh="阅读笔记" data-en="READING NOTES"></div><div class="editor" contenteditable="true" role="textbox" aria-multiline="true" aria-label="阅读笔记" spellcheck="false"></div></div>
		<div class="media-area" id="pl-images" role="tabpanel" aria-labelledby="pl-tab-images" hidden></div>
		<div class="status" role="status" aria-live="polite"></div><div class="footer"><div class="save-info"><span class="draft"></span><button type="button" class="agent-status" aria-live="polite"></button></div><button class="save"></button></div><div class="resize" title="调整窗口大小">◢</div>
		</section><div class="mini" hidden role="button" tabindex="0" aria-label="展开 PaperLoop"><img class="pet-image" alt="" draggable="false"><i class="mini-mark" aria-hidden="true"></i><span>PaperLoop</span></div>`;
		for(const name of ['panel','bar','title','meta','target','settings','font','literature','webpage','picker','query','results','conflict','content','editor','status','draft','footer','save','resize','mini','tab-notes','tab-images','media-area'])el[name]=shadow.querySelector('.'+name);
		const choices=document.createElement('div');choices.innerHTML='<label><span data-zh="整体主题" data-en="Theme"></span><select class="theme" aria-label="整体主题"><optgroup label="小动物 · Animals"><option value="cowcat" data-zh="奶牛猫 · 黑白与粉" data-en="Cow cat · black, white, pink"></option><option value="shiba" data-zh="柴犬 · 赤橙与奶白" data-en="Shiba · orange, cream"></option></optgroup><optgroup label="自然 · Nature"><option value="iris" data-zh="鸢尾 · 紫花与叶绿" data-en="Iris · violet, leaf green"></option><option value="tide" data-zh="潮汐 · 海蓝与落日" data-en="Tide · sea blue, sunset"></option></optgroup><optgroup label="纸张 · Paper"><option value="paper" data-zh="暖纸 · 热茶与书" data-en="Warm paper · tea and a book"></option><option value="sage" data-zh="雾松 · 松枝与麻雀" data-en="Sage · pine and a sparrow"></option><option value="ink" data-zh="墨蓝 · 月亮与猫头鹰" data-en="Ink · moon and an owl"></option></optgroup></select></label><label><span data-zh="插画风格" data-en="Illustration"></span><select class="art" aria-label="插画风格"><option value="ink" data-zh="墨线淡彩" data-en="Ink and wash"></option><option value="watercolor" data-zh="水彩方块拼贴" data-en="Watercolor squares"></option></select></label><label><span data-zh="明暗外观" data-en="Appearance"></span><select class="mode" aria-label="明暗外观"><option value="light" data-zh="浅色" data-en="Light"></option><option value="dark" data-zh="深色" data-en="Dark"></option><option value="auto" data-zh="跟随系统" data-en="System"></option></select></label>';el.settings.prepend(choices);el.theme=shadow.querySelector('.theme');el.mode=shadow.querySelector('.mode');el.art=shadow.querySelector('.art');
		const notebook=document.createElement('div');notebook.className='notebook-flow';el.content.before(notebook);notebook.append(el.content,el['media-area']);el.content.removeAttribute('role');el.content.removeAttribute('aria-labelledby');el['media-area'].removeAttribute('role');el['media-area'].removeAttribute('aria-labelledby');
		const petChoices=document.createElement('div');petChoices.innerHTML='<label><span data-zh="缩小后" data-en="When minimized"></span><select class="minimizeMode" aria-label="缩小后"><option value="pet" data-zh="浏览器宠物" data-en="Browser pet"></option><option value="ribbon" data-zh="简洁书签" data-en="Bookmark ribbon"></option></select></label><label><span data-zh="宠物伙伴" data-en="Pet companion"></span><select class="pet" aria-label="宠物伙伴"><option value="theme" data-zh="跟随主题" data-en="Match theme"></option><option value="cowcat" data-zh="奶牛猫" data-en="Cow cat"></option><option value="shiba" data-zh="柴犬" data-en="Shiba"></option></select></label>';choices.append(petChoices);el.minimizeMode=petChoices.querySelector('.minimizeMode');el.pet=petChoices.querySelector('.pet');
		const token=generation;
		gallery=new Zotero.PaperLoopGallery(el['media-area'],el.panel,{
			t,request:extra=>{if(!valid(token))return Promise.reject(new Error('页面已切换'));return api.paperLoopNotebook(params(extra));},
			canLoad:()=>!!state.selectedTarget,
			onCount:imageCount,onBusy:value=>{if(valid(token)){if(imagesBusy!==value)invalidateSync();imagesBusy=value;render();}},
			noteSaving:()=>initializing||!draftReadable||saving||restoring,hasTarget:()=>!!state.selectedTarget,
			chooseTarget:()=>{el.picker.hidden=false;el.settings.hidden=true;message(t('请先选择保存分类','Choose a collection first'),'error');},
			reload:async()=>{if(valid(token))await refresh(true);if(valid(token))await pendingImages();},message,
			isExcluded:id=>flow?.excluded.has(id),onRemove:r=>flow.remove(r),onOpen:r=>{if(flow?.linking){flow.attach(r);return true;}return false;},
			links:r=>flow?flow.associated(r):[],onLink:r=>flow.attach(r),onUnlink:(entry,r)=>flow.unlink(entry,r.id),heading:r=>flow?flow.caption(r):r.caption,
			imageName:r=>flow?flow.imageName(r):r.caption,onRename:(r,name)=>flow.rename(r,name)
		});
		flow=new Zotero.PaperLoopFlow(shadow,el.editor,{t,locked:()=>initializing||!draftReadable||saving||imagesBusy||restoring,editLocked:()=>initializing||!draftReadable||(saving&&!autoSaving)||imagesBusy||restoring,gallery:()=>gallery,changed,refreshGallery:()=>{gallery.setPending(gallery.rawPending||[]);gallery.setSaved(allImages());flow.update();},message});
		for(const [key,theme] of Object.entries(Zotero.PaperLoopThemes.palettes))if(![...el.theme.options].some(o=>o.value===key)){const option=document.createElement('option');option.value=key;option.textContent=theme.name;el.theme.append(option);}
		const utility=document.createElement('div');utility.className='panel-tools';utility.innerHTML='<div role="group" aria-label="面板大小"><button type="button" class="panel-smaller" aria-label="缩小面板">−</button><span class="panel-size">窗口</span><button type="button" class="panel-larger" aria-label="放大面板">＋</button><button type="button" class="panel-fit">适应</button></div><div><button type="button" class="image-import">添加图片</button><button type="button" class="backup-open">备份</button></div><input type="file" class="image-files" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden>';
		shadow.querySelector('.context').after(utility);
		const backups=document.createElement('section');backups.className='backups';backups.hidden=true;backups.setAttribute('aria-label','备份与恢复');backups.innerHTML='<header><h3>备份与恢复</h3><button type="button" class="backup-close" aria-label="关闭备份">×</button></header><p>自动保留最近 20 个版本。恢复前也会备份当前内容。</p><div class="backup-actions"><button type="button" class="backup-now">立即备份</button><button type="button" class="backup-remote">从 Zotero 载入</button></div><div class="backup-list" aria-live="polite"></div><p>本机数据被清空后，可从 Zotero 载入已保存的笔记与图片。</p>';
		el.panel.append(backups);el.backups=backups;el['backup-list']=backups.querySelector('.backup-list');
		const extras=document.createElement('style');extras.textContent=`.panel-tools{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:5px 12px 10px;background:var(--bg);flex-shrink:0}.panel-tools>div{display:flex;align-items:center;gap:3px}.panel-tools button{font-size:11px;padding:5px 7px;border:1px solid var(--line);border-radius:6px;background:var(--paper);color:var(--text)}.panel-size{font-size:10px;color:var(--muted);padding:0 3px}.backups{position:absolute;inset:0;z-index:8;background:var(--paper);color:var(--text);padding:20px;display:flex;flex-direction:column;border-radius:inherit}.backups header{display:flex;align-items:center;justify-content:space-between;gap:10px}.backups h3{font-size:16px;margin:0}.backups p{font-size:12px;line-height:1.7;color:var(--muted)}.backup-close{font-size:24px}.backup-actions{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}.backups button{color:var(--accent);padding:7px;border:1px solid var(--line);border-radius:6px}.backup-list{overflow:auto;flex:1;min-height:0;font-size:12px}.backup-row{display:flex;align-items:center;gap:10px;justify-content:space-between;padding:13px 0;border-top:1px solid var(--line)}.backup-row>div{min-width:0}.backup-row strong{font-size:12px;font-weight:500}.backup-row p{overflow-wrap:anywhere;margin:5px 0}.backup-row button{flex-shrink:0}.editor{position:relative}`;shadow.append(extras);
		const design=document.createElement('style');design.textContent=Zotero.PaperLoopThemes.css+`
		.panel{--am-muted:color-mix(in srgb,var(--text) 72%,var(--paper));--am-line:color-mix(in srgb,var(--text) 12%,var(--paper));--am-chip:color-mix(in srgb,var(--text) 5%,var(--paper));--am-ok:#287546;--am-link:#3d709b;--am-wash:#e9f4ff}
		.panel[data-dark=true]{--am-ok:#82d8a2;--am-link:#b4d9fa;--am-wash:#243d53}
		.panel .bar{padding-block:8px}
		.panel .brand{letter-spacing:-.035em}
		.panel .context .title{font:600 15px/1.45 var(--sans);max-width:61%;letter-spacing:-.015em}
		.panel .context .meta{font:11px/1.5 var(--sans);letter-spacing:.01em}
		.panel .context .target{border-color:var(--am-line);font-size:11px;max-width:72%}
		.panel .panel-tools,.panel .footer{border-color:var(--am-line)}
		.panel .panel-tools .backup-open,.panel .panel-tools .image-import,.panel .save,.panel .flow-add{border-radius:8px;box-shadow:0 1px 2px #14141414}
		.panel .panel-tools .backup-open,.panel .flow-add{border:1px solid var(--am-line)}
		.panel .content,.panel .media-area{border-color:var(--am-line);border-radius:12px}
		.panel .footer{align-items:center;padding:12px 14px}
		.panel .save-info{gap:3px;min-width:0}
		.panel .agent-status{border-radius:6px;text-underline-offset:2px}
		.panel .footer .agent-status{font-size:12px;font-weight:500;line-height:1.5}
		.panel .footer .agent-status::after{content:"";width:5px;height:5px;border-right:1.3px solid;border-bottom:1.3px solid;transform:rotate(-135deg);margin:3px 3px 0 0}
		.panel .footer .agent-status[aria-expanded=true]::after{transform:rotate(45deg);margin-top:-2px}
		.panel .agent-menu{display:flex;flex-direction:column;min-height:0;flex:1 1 auto;background:var(--paper);color:var(--text);font:13px/1.5 var(--sans);border-top:1px solid var(--am-line);text-align:start;overflow:hidden}
		.agent-menu[hidden],.agent-menu [hidden],.panel[data-agent=open] :is(.panel-tools,.notebook-tabs,.content,.media-area,.status,.conflict,.save,.draft){display:none!important}
		.panel[data-agent=open] .context{padding-block:10px;min-height:104px}
		.panel[data-agent=open] .footer{padding:8px 16px}
		.agent-menu :is(h3,h4,p){margin:0;padding:0;color:inherit;background:none}
		.agent-menu button{border:1px solid var(--am-line);background:var(--paper);border-radius:7px;padding:5px 10px;min-height:28px;color:var(--text);font:500 12px/1.4 var(--sans);white-space:nowrap;cursor:pointer}
		.agent-menu button:hover:not(:disabled){background:var(--am-chip);border-color:color-mix(in srgb,var(--text) 35%,transparent)}
		.agent-menu button:disabled{cursor:default}
		.agent-menu[aria-busy=true] button{pointer-events:none}
		.agent-menu :is(.am-top,.am-top>div,.am-device,.am-pair,.am-row,.am-head,.am-foot,.am-end){display:flex;align-items:center;justify-content:space-between;gap:8px}
		.agent-menu .am-top{padding:10px 16px;border-bottom:1px solid var(--am-line)}
		.am-top svg{color:#6e9fc5}
		.agent-menu .am-top h3{font:600 16px/1.4 var(--sans);letter-spacing:-.02em}
		.agent-menu [data-op=close]{border:none;font-size:20px;line-height:1;padding:3px 6px}
		.agent-menu .am-body{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:13px 17px;min-height:0}
		.am-title{display:flex;align-items:center;gap:8px;font:600 14px/1.5 var(--sans)}
		.am-title::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--line)}
		.am-title[data-state=on]::before{background:#5cbf6a;box-shadow:0 0 0 3px #5cbf6a18}
		.am-title[data-state=paused]::before{background:#cd913d}
		.agent-menu :is(.am-sub,.am-tip,.am-foot,.am-end,.am-site){color:var(--am-muted);font:12px/1.5 var(--sans)}
		.agent-menu .am-sub{margin:2px 0 0 16px;font-variant-numeric:tabular-nums}
		.agent-menu .am-tip{margin-block:8px}
		.agent-menu h4{font:600 12px/1.5 var(--sans);margin:10px 0 6px;padding-top:9px;border-top:1px solid var(--am-line)}
		.am-rows,.am-tasks{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
		.am-row{padding:8px 10px;min-height:40px;background:var(--am-chip);border-radius:8px}
		.am-name{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
		.agent-menu .am-default{border-radius:20px;font-size:11px;min-height:23px;padding:2px 8px;color:var(--am-muted)}
		.agent-menu .am-default[data-active=true]{background:var(--am-wash);color:var(--am-link);border-color:transparent;opacity:1}
		.agent-menu .am-switch,.agent-menu .am-switch:hover:not(:disabled){flex:none;position:relative;background:color-mix(in srgb,var(--text) 22%,var(--paper));border-radius:18px;width:32px;height:18px;min-height:18px;border:none;padding:0}
		.agent-menu .am-switch[aria-checked=true],.agent-menu .am-switch[aria-checked=true]:hover:not(:disabled){background:var(--text)}
		.am-switch::before{content:"";position:absolute;inset:-6px -3px}
		.am-switch::after{content:"";position:absolute;top:2px;left:2px;border-radius:50%;background:var(--paper);width:14px;height:14px;box-shadow:0 1px 2px #0002;transition:transform 160ms ease}
		.am-switch[aria-checked=true]::after{transform:translateX(14px)}
		.am-task{border:1px solid var(--am-line);padding:9px 11px;border-radius:9px}
		.am-head{font-size:11px;color:var(--am-muted)}
		.am-state[data-saved=true]{color:var(--am-ok);font-weight:600}
		.am-state[data-saved=true]::before{content:"";display:inline-block;height:8px;width:4px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:0 7px 1px 3px}
		.am-paper{font:600 13px/1.4 var(--sans);margin:4px 0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
		.am-pdf{font-size:11px;color:var(--am-muted);padding:1px 5px;border-radius:4px;background:var(--am-chip)}
		.am-end{padding-top:8px}
		.am-end span{flex:1}
		.agent-menu :is([data-op=disconnect],[data-op=pairing]){border:0;color:var(--am-link);padding-inline:2px}
		.agent-menu [data-op=forget],.agent-menu .am-error{color:var(--danger)}
		.agent-menu .am-error{font-size:12px;margin-top:10px}
		.agent-menu .am-pair{margin-top:6px}
		.agent-menu input.am-code{min-width:0;flex:1;padding:6px;color:var(--text);background:var(--paper);border:1px solid var(--am-line);border-radius:6px;font:13px/1.5 var(--mono)}
		@media(prefers-reduced-motion:reduce){.am-switch::after{transition:none}}
`;shadow.append(design);
		const fileInput=utility.querySelector('.image-files');fileInput.onchange=()=>{const files=[...fileInput.files];fileInput.value='';importFiles(files).catch(e=>message(errorText(e),'error'));};
		utility.querySelector('.image-import').onclick=()=>fileInput.click();utility.querySelector('.backup-open').onclick=showBackups;
		utility.querySelector('.panel-smaller').onclick=()=>resizePanel(1/1.12);utility.querySelector('.panel-larger').onclick=()=>resizePanel(1.12);utility.querySelector('.panel-fit').onclick=()=>{appearance.width=Math.min(620,innerWidth-24);appearance.height=innerHeight-24;appearance.top=12;appearance.left=null;geometry();persistGeometry();};
		backups.querySelector('.backup-close').onclick=()=>{backups.hidden=true;};backups.querySelector('.backup-now').onclick=()=>checkpoint().then(showBackups).catch(e=>message(errorText(e),'error'));backups.querySelector('.backup-remote').onclick=()=>restoreFromZotero().catch(e=>message(errorText(e),'error'));
		for(const view of ['notes','images'])el['tab-'+view].onclick=()=>setView(view);
		shadow.querySelector('.notebook-tabs').onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setView(activeView==='notes'?'images':'notes',true);}};
		const bind=(name,fn)=>shadow.querySelector('.'+name).addEventListener('click',fn);
		el.agent=shadow.querySelector('.agent-status');
		mountAgentMenu();
		bind('agent-status',e=>{if(e.isTrusted)toggleAgentMenu(el.agentMenu.hidden);});
		refreshAgent();
		bind('more',()=>{if(!el.agentMenu.hidden)toggleAgentMenu(false);el.settings.hidden=!el.settings.hidden;el.picker.hidden=true;});
		bind('theme-toggle',()=>{if(!el.agentMenu.hidden)toggleAgentMenu(false);el.settings.hidden=!el.settings.hidden;el.picker.hidden=true;if(!el.settings.hidden)el.theme.focus();});
		for(const name of ['theme','mode','art','minimizeMode','pet'])el[name].onchange=()=>{appearance[name]=el[name].value;render();geometry();persistGeometry();};
		bind('target',()=>{if(!el.agentMenu.hidden)toggleAgentMenu(false);el.picker.hidden=!el.picker.hidden;el.settings.hidden=true;if(!el.picker.hidden){loadTargets();el.query.focus();}});
		bind('close',()=>{dismissedDocumentKey=state.documentKey;api.paperLoopSetPinned(false).catch(Zotero.logError);sidebar.close();});
		bind('minimize',()=>setMinimized(true));bind('save',()=>sidebar.save());bind('remote',()=>loadRemote().catch(e=>message(errorText(e),'error')));
		bind('local',()=>keepLocal().catch(e=>message(errorText(e),'error')));
		bind('refresh',()=>{loadTargets();pendingImages();});bind('reset',()=>{appearance={...appearance,width:480,height:760,left:null,top:24};geometry();persistGeometry();});
		bind('copy',()=>navigator.clipboard.writeText(el.editor.innerText).then(()=>message(t('文字已复制；图片仍保留在笔记和草稿中','Text copied; images remain in the note and draft.'),'ready'),e=>message(errorText(e),'error')));
		bind('recover',showBackups);
		bind('language',changeLanguage);
		el.font.onchange=()=>{appearance.font=el.font.value;render();persistGeometry();};el.query.oninput=results;
		for(const input of [el.literature,el.webpage])input.onchange=async()=>{
			const token=generation, previous={...state.autoDisplayCategories};
			state.autoDisplayCategories={literature:el.literature.checked,webpage:el.webpage.checked};
			try{await api.paperLoopSetAutoDisplayCategories(state.autoDisplayCategories);}catch(e){if(valid(token)){state.autoDisplayCategories=previous;render();message(errorText(e),'error');}}
		};
		el.editor.oninput=changed;
		el.editor.addEventListener('compositionstart',()=>{composing=true;clearTimeout(autoSaveTimer);});
		el.editor.addEventListener('compositionend',()=>{composing=false;changed();});
		// The IME commits on blur, but compositionend is not guaranteed (e.g. the
		// editor is locked mid-composition). A stuck flag blocks all saving.
		el.editor.addEventListener('blur',()=>{if(composing){composing=false;changed();}});
		el.editor.onpaste=e=>{e.preventDefault();if(initializing||!draftReadable)return;const files=[...(e.clipboardData?.files||[])];if(files.length){importFiles(files).catch(err=>message(errorText(err),'error'));return;}const value=e.clipboardData?.getData('text/plain');if(value)document.execCommand('insertText',false,value);};
		el.panel.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();});
		el.panel.addEventListener('drop',e=>{e.preventDefault();const files=e.dataTransfer?.files;if(files?.length)importFiles(files).catch(err=>message(errorText(err),'error'));});
		el.editor.onclick=e=>{
			const img=e.target.closest('img');const link=e.target.closest('a');
			if(link){e.preventDefault();if((e.ctrlKey||e.metaKey)&&/^https?:\/\//.test(link.href))window.open(link.href,'_blank','noopener,noreferrer');return;}
			if(!img||!img.dataset.attachmentKey)return;
			gallery.setSaved(allImages());gallery.open('saved:'+img.dataset.attachmentKey);
		};
		el.mini.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setMinimized(false);}};
		shadow.addEventListener('keydown',e=>{if(!gallery.viewer.hidden)return;if(e.key==='Escape'){if(!el.agentMenu.hidden){toggleAgentMenu(false);return;}el.settings.hidden=true;el.picker.hidden=true;el.backups.hidden=true;flow.linking=false;flow.update();}if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();sidebar.save();}});
		drag(el.bar,'move');drag(el.resize,'resize');drag(el.mini,'mini');
		(document.body||document.documentElement).append(host);window.addEventListener('resize',geometry);
	}
	// Drafts, staged images and backups are stored per address. When the same
	// article only changes its address, move them along instead of showing an
	// empty notebook (the old draft would otherwise look lost).
	async function carryDraft(from, to) {
		const stored=await browser.storage.local.get(null),copy={};
		const identity=row=>JSON.stringify([row.html,row.baseHTML,row.libraryID,row.targetID,row.removedImages,row.imageNames]);
		for(const [key,value] of Object.entries(stored)){
			const draftKey=key===DRAFT+from||(key.startsWith('paperloop:notebookDraft:v2:')&&key.endsWith(':'+from));
			const recoveryKey=['paperloop:recovery:v1:','paperloop:conflicts:v1:'].some(prefix=>key===prefix+from);
			if(!draftKey&&!recoveryKey)continue;
			const targetKey=key.slice(0,-from.length)+to,existing=stored[targetKey];
			if(draftKey&&existing&&identity(existing)!==identity(value))throw new Error(t('新地址已有另一份草稿，已保留两边内容，未自动覆盖','The new address has another draft. Both versions were kept; nothing was overwritten.'));
			if(!existing)copy[targetKey]=value;
		}
		if(Object.keys(copy).length)await browser.storage.local.set(copy);
		await api.paperLoopNotebook({action:'rekey',fromKey:from,documentKey:to});
	}
	// Called when the page address no longer matches the notebook. The
	// background republishes on most route changes; this covers the rest
	// (e.g. auto-open disabled), which otherwise fail with "page switched".
	async function followURL() {
		if(!host||!state||currentKey()===state.documentKey)return false;
		if(initializing||saving||imagesBusy||importing||restoring)return false;
		const {title,translatorLabel,translatorName,autoDisplayCategories,pageCategory,canSave,minimized}=state;
		await sidebar.show({title:document.title||title,translatorLabel,translatorName,autoDisplayCategories,pageCategory,canSave,minimized,view:activeView,documentKey:currentKey()});
		return !!host&&state.documentKey===currentKey();
	}
	this.show = function (props={}) {
		showQueue=showQueue.catch(()=>{}).then(async()=>{
			await preferences();
			const key=props.documentKey||currentKey();
			if(host&&state.documentKey===key){const minimized=state.minimized;state={...state,...props,minimized};render();return {open:true};}
			if(host){
				const from=state.documentKey,carry=sameDocument(from,key)&&state.fingerprint===fingerprint();
				try{await persist();if(carry)await carryDraft(from,key);}
				catch(e){message(t('地址更新未完成，原草稿仍保留：','Address update paused; the original draft is kept: ')+errorText(e),'error');return {open:true,migrationFailed:true};}
				if(key!==currentKey())return {open:true,stale:true};
				this.close();
			}
			const token=++generation;state={...props,documentKey:key,open:true,minimized:!!props.minimized,fingerprint:fingerprint()};
			baseHTML='';dirty=false;saving=false;imagesBusy=false;importing=false;reviewRestore=false;restoring=false;initializing=true;draftReadable=true;pendingCount=0;savedImageCount=0;remoteConflict=null;targets=[];create();loadHTML(EMPTY);render();geometry();setView(props.view||'notes');
			message(t('正在连接 Zotero…','Connecting to Zotero…'));
			try {
			try {
				const keyNew=DRAFT+key,keyOld='paperloop:draft:v1:'+key.slice(0,1800),keySync='paperloop:sync:v1:'+key.slice(0,1800);
				const stored=await browser.storage.local.get([keyNew,keyOld,keySync]);
				if(!valid(token))return {open:false};
				if(stored[keyNew]&&typeof stored[keyNew].html==='string'){
					flow.restoreDraft(stored[keyNew].removedImages,stored[keyNew].imageNames);loadHTML(stored[keyNew].html);baseHTML=stored[keyNew].baseHTML||'';dirty=!!stored[keyNew].dirty;reviewRestore=!!stored[keyNew].reviewRestore;
					state.draftLibraryID=stored[keyNew].libraryID;state.draftTargetID=stored[keyNew].targetID;
					if(!state.draftLibraryID&&dirty)reviewRestore=true;
				}else if(typeof stored[keyOld]==='string'&&stored[keyOld]){
					loadHTML('<h1>PaperLoop 思考</h1><p>'+escape(stored[keyOld]).replace(/\n/g,'<br>')+'</p>');
					dirty=!(stored[keySync]&&stored[keySync].syncedText===stored[keyOld]);
					if(dirty)reviewRestore=true;
				}
			}catch(e){if(valid(token)){draftReadable=false;message(t('无法读取本机草稿：','Could not read draft: ')+errorText(e),'error');}}
			if(!valid(token))return {open:false};
			await loadTargets();if(!valid(token))return {open:false};await pendingImages();
			if(valid(token)){clearInterval(refreshTimer);refreshTimer=setInterval(tick,5000);}
			return {open:!!host};
			}finally{if(valid(token)){initializing=false;render();if(draftReadable){persist().catch(Zotero.logError);if(state.draftLibraryID&&!state.selectedTarget)message(t('草稿所属文库当前不可用，请确认保存分类；尚未写入其他文库','The draft library is unavailable. Confirm the destination; no other library was changed.'),'error');else if(reviewRestore)message(t('草稿已恢复，请确认分类后点击保存；尚未自动写入 Zotero','Draft recovered. Confirm the destination and save; automatic saving is paused.'));}else message(t('本机草稿未能读取，原草稿未被覆盖；请关闭并重新打开面板后继续编辑','Local draft could not be read and was not replaced. Close and reopen this panel before editing.'),'error');scheduleAutoSave();}}
		});
		return showQueue;
	};
	this.update = props => props && props.open===false ? this.close() : this.show(props);
	this.autoDisplay = props => {
		if(!props || props.open===false)return Promise.resolve({open:false});
		if(dismissedDocumentKey && dismissedDocumentKey === props.documentKey)return Promise.resolve({open:false,dismissed:true});
		return this.show(props);
	};
	this.close = () => {
		if(host&&!saving&&!imagesBusy)gallery?.finishRename();
		if(host)persist().catch(Zotero.logError);
		generation++;saveRun++;clearTimeout(saveWatchdog);kickSaveWatchdog=()=>{};invalidateSync();clearTimeout(draftTimer);clearTimeout(autoSaveTimer);clearInterval(refreshTimer);window.removeEventListener('resize',geometry);composing=false;autoSaving=false;
		if(gallery)gallery.dispose();gallery=null;
		if(flow)flow.dispose();flow=null;
		if(host)host.remove();host=null;shadow=null;el={};state=null;saving=false;imagesBusy=false;initializing=false;return {open:false};
	};
	this.status = () => ({open:!!host,minimized:!!(state&&state.minimized),documentKey:state&&state.documentKey});
	this.save = async (options={}) => {
		if(host&&state&&!options.followed&&currentKey()!==state.documentKey){
			// Save to the article actually shown, never to a stale address.
			if(await followURL())return sidebar.save({...options,followed:true});
			return;
		}
		if(host&&!options.automatic&&(composing||imagesBusy||importing||restoring)){
			// Ctrl+S can reach here while the button is disabled; say why nothing happens.
			message(composing?t('输入法仍在组字，确认文字后再保存','Finish the IME input, then save again.'):t('图片仍在处理，完成后再保存','Images are still being processed. Save again when they finish.'),'error');
			return;
		}
		if(!host||initializing||!draftReadable||saving||imagesBusy||importing||restoring||composing||!state.selectedTarget||remoteConflict)return;
		if(!gallery.finishRename())return;
		clearTimeout(autoSaveTimer);
		const token=generation,run=++saveRun;invalidateSync();saving=true;autoSaving=!!options.automatic;render();message(t('正在同步到 Zotero…','Syncing to Zotero…'));
		// A newer run (or the watchdog) supersedes this one; its late result is ignored.
		const live=()=>valid(token)&&run===saveRun;
		kickSaveWatchdog=()=>{
			clearTimeout(saveWatchdog);
			saveWatchdog=setTimeout(()=>{
				if(!live())return;
				saveRun++;pendingRead++;saving=false;autoSaving=false;invalidateSync();kickSaveWatchdog=()=>{};
				// An image batch that stopped reporting would otherwise keep Save disabled.
				if(gallery?.progressData&&!gallery.progressData.finished)gallery.progress({...gallery.progressData,finished:true});
				render();
				message(t('Zotero 长时间没有回应，已停止等待；后台可能仍在处理。请确认草稿状态后再保存','Zotero has not responded for a while; background processing may continue. Check the draft status before retrying.'),'error');
			},SAVE_STALL_MS);
		};
		kickSaveWatchdog();
		let completed=false;
		const accept=async(result,sent,revision)=>{
			if(!live())return false;
			const local=serialize(),merge=revision===editRevision?{ok:true,html:result.noteHTML}:Zotero.PaperLoopSync.merge(clean(sent),clean(local),clean(result.noteHTML));
			if(!merge.ok){remoteConflict={...result,status:'existing'};dirty=true;await persist();return false;}
			// Typing during an automatic save belongs to the next revision, not the response.
			// An unchanged save response must not replace the focused DOM: doing so
			// loses the caret and the next keystroke can land in another paragraph.
			if(!equivalent(local,merge.html))loadHTML(merge.html);
			baseHTML=result.noteHTML;shellHTML=result.noteHTML;state.remote={...result,status:'existing'};remoteConflict=null;
			dirty=!equivalent(serialize(),baseHTML)||flow.hasDraftChanges();await persist();return live();
		};
		try {
			await persist();if(!live())return;
			for(let attempt=0;attempt<3;attempt++){
				if(!live())return;
				try{
					const remote=await api.paperLoopGetDocumentState(params());if(!live())return;state.remote=remote;
					if(remote.status==='existing'&&remote.noteHTML&&!reconcile(remote)){
						message(t('同一处内容被两端修改，请选择保留哪一版；两版均会备份','Both sides edited the same content. Choose a version; both are backed up.'),'error');return;
					}
					const html=serialize(),revision=editRevision;
					let result=await api.paperLoopNotebook(params({action:'save',noteHTML:html,baseHTML,includePendingImages:true,excludedImageIDs:flow.excludedIDs(),imageCaptions:flow.pendingNames()}));
					if(!await accept(result,html,revision))return;
					await pendingImages();if(!live())return;
					// Persist image associations/presentation using the same protected endpoint.
					const formatted=serialize(),formattedRevision=editRevision;
					if(formatted!==comparable(baseHTML)){
						const normalized=await api.paperLoopNotebook(params({action:'save',noteHTML:formatted,baseHTML,includePendingImages:false}));
						if(!await accept(normalized,formatted,formattedRevision))return;result={...result,...normalized,images:result.images};
					}
					const excluded=flow.excludedIDs();if(excluded.length){const discarded=await api.paperLoopNotebook(params({action:'discard-images',ids:excluded}));if(!live())return;flow.restoreDraft(discarded.failed.map(r=>r.id),flow.pendingNames());await pendingImages();}
					if(!live())return;
					const failed=result.images&&result.images.failed.length||0;completed=!failed;if(completed)reviewRestore=false;
					dirty=!equivalent(serialize(),baseHTML)||flow.hasDraftChanges();await persist();if(!live())return;
					const snapshotFailed=result.snapshot?.status==='failed';
					message(failed?t(`文字已保存；${failed} 张图片未保存，已保留，可重试`,`Text saved; ${failed} images retained for retry.`):snapshotFailed?t(result.snapshot.message,'Notes saved; webpage snapshot failed. Save again to retry.'):t('已与 Zotero 同步','Synced with Zotero'),failed||snapshotFailed?'error':'ready');break;
				}catch(error){if(!live())return;if(error.status!==409||attempt===2)throw error;}
			}
		}catch(e){if(live()){message(saveErrorText(e),'error');if(e.status===409){saving=false;invalidateSync();await refresh(true);}}}
		finally{if(run===saveRun){clearTimeout(saveWatchdog);kickSaveWatchdog=()=>{};}if(live()){saving=false;autoSaving=false;invalidateSync();render();if(completed){reviewRestore=false;scheduleAutoSave();}}}
	};
	this.debugState = () => host ? {open:true,documentKey:state.documentKey,minimized:!!state.minimized,thought:el.editor.innerText,noteHTML:serialize(),baseHTML,dirty,saving,initializing,font:appearance.font,theme:appearance.theme,mode:appearance.mode,art:appearance.art,themeImageLoaded:shadow.querySelector('.theme-photo').naturalWidth>0,excludedImages:flow?flow.excludedIDs():[],selectedImages:gallery?[...gallery.selected]:[],selectedTargetID:state.selectedTarget&&state.selectedTarget.targetID,status:el.status.textContent,draftStatus:el.draft.textContent,remoteConflict:!!remoteConflict,autoDisplaySettingsOpen:!el.settings.hidden,autoDisplayCategories:state.autoDisplayCategories,rectangle:host.getBoundingClientRect().toJSON(),images:allImages().length,pendingCount,activeView,imagesBusy} : {open:false};
	this.debugSetThought = value => {el.editor.innerHTML='<p>'+escape(value).replace(/\n/g,'<br>')+'</p>';changed();};
	this.debugClickClose = () => shadow.querySelector('.close').click();
	this.debugClickMinimize = () => setMinimized(true);
	this.debugClickMiniTab = () => setMinimized(false);
	this.debugToggleAutoDisplaySettings = () => shadow.querySelector('.more').click();
	this.debugClickChoose = () => el.target.click();
	this.debugClickSave = () => this.save();
	this.debugRefreshZotero = () => refresh(true);
	this.debugLoadRemote = loadRemote;
	this.debugResetPosition = () => shadow.querySelector('.reset').click();
	this.debugSelectResult = (index=0) => selectTarget(targets[index]);
	this.debugSetLanguage = value => {lang=value==='en'?'en':'zh';render();};
	this.debugDragBy = (dx,dy) => {const r=host.getBoundingClientRect();appearance.left=r.left+dx;appearance.top=r.top+dy;geometry();persistGeometry();};
	window.addEventListener('pagehide',()=>persist().catch(Zotero.logError));
	document.addEventListener('visibilitychange',()=>{if(document.hidden)persist().catch(Zotero.logError);else{refreshAgent();refresh(true);}});
	window.addEventListener('focus',()=>refresh(true));
	browser.runtime.onMessage.addListener(messageData=>{
		if(messageData?.type==='paperloop-agent-open'&&window.top===window){
			return (async()=>{
				if(!host||state.documentKey!==currentKey())await sidebar.show({documentKey:currentKey(),title:document.title});
				if(!host)return {ok:false};
				if(state.minimized)setMinimized(false);toggleAgentMenu(true);return {ok:true};
			})();
		}
		if(!messageData||messageData.type!=='paperloop:image-status'||messageData.documentKey!==currentKey())return;
		(async()=>{
			if(messageData.show&&!host)await this.show({documentKey:currentKey(),title:document.title,view:messageData.gallery?'images':'notes'});
			if(host){
				const token=generation;
				if(messageData.batch)gallery.progress(messageData.batch);
				// Do not remap pending UUIDs before the matching native images arrive.
				if(saving){kickSaveWatchdog();message(messageData.message,messageData.kind);return;}
				await pendingImages();if(!valid(token))return;
				if(messageData.kind==='ready'||(messageData.batch&&messageData.batch.finished))await refresh(true);
				if(valid(token))message(messageData.message,messageData.kind);
			}
			else {
				await preferences();
				const dark=appearance.mode==='dark'||appearance.mode==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches,c=Zotero.PaperLoopThemes.colors(appearance.theme,dark);
				const toast=document.createElement('div');toast.style.cssText=`all:initial;position:fixed;right:24px;bottom:24px;z-index:2147483647;padding:12px 18px 12px 16px;background:${c.paper};color:${c.text};border:1px solid ${c.line};border-left:3px solid ${c.pop};border-radius:10px;box-shadow:0 12px 30px -10px #1a1d2240;font:13px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;max-width:380px;`;
				toast.textContent=messageData.message;document.documentElement.append(toast);setTimeout(()=>toast.remove(),4500);
			}
		})().catch(Zotero.logError);
	});
};
