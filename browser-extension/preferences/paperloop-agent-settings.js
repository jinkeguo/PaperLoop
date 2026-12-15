(() => {
	const panel = document.getElementById('paperloop-agent');
	const find = id => document.getElementById('paperloop-agent-' + id);
	const label = find('status'), feedback = find('feedback');
	const input = find('code'), connect = find('connect'), disconnect = find('disconnect');
	let paired = false, pending = false, polling = false, revision = 0;
	let lastError = '', showSuccessUntil = 0, focusOnOpen = false;
	let shownTargets = '', language = 'zh';
	const t = (zh,en) => language==='en'?en:zh;
	function localize(value){
		language = value==='en'?'en':'zh';
		find('title').textContent = t('PaperLoop · Agent 收藏','PaperLoop · Agent');
		find('instructions').textContent = t('使用配对码时，请在 5 分钟内输入。','If you use a pairing code, enter it within five minutes.');
		find('default').textContent = t('默认分类','Default collection');
		connect.textContent = t('配对并开启','Connect');
		disconnect.textContent = t('关闭授权','Disconnect');
		input.placeholder = t('8 位配对码','8-character code');
		input.setAttribute?.('aria-label',input.placeholder);
		find('close-hint').textContent = t('断开连接会清除本次任务，已存文献会保留。','Disconnecting clears this queue. Saved papers stay in Zotero.');
		find('scope').textContent = t('从 Zotero 的 PaperLoop 菜单连接浏览器并选择有效期。在浏览器侧栏管理各分类。','Connect in the PaperLoop menu in Zotero. Manage individual collections in the sidebar.');
		const hint=find('setup').querySelector?.('.agent-hint');
		if(hint)hint.textContent=t('也可以直接在 Zotero 的 Agent 菜单中连接浏览器。','You can also connect directly in the Zotero Agent menu.');
		shownTargets='';
	}
	if(browser.storage?.local)browser.storage.local.get('paperloop:language:v1').then(r=>{localize(r['paperloop:language:v1']);update('status');});
	browser.storage?.onChanged?.addListener((changes,area)=>{
		if(area==='local'&&changes['paperloop:language:v1']){localize(changes['paperloop:language:v1'].newValue);update('status');}
	});

	function tell(node, text, mode = '') {
		if (node.textContent !== text) node.textContent = text;
		node.dataset.mode = mode;
		node.hidden = !text;
	}

	function expiry(timestamp) {
		const date = new Date(timestamp);
		if (!Number.isFinite(date.getTime())) return t('请在 Zotero 查看授权期限','Check access in Zotero');
		const clock = date.toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit', hour12:false});
		return (date.toDateString() === new Date().toDateString() ? t('今天 ','Today ') : t('明天 ','Tomorrow ')) + clock + t(' 自动关闭',' expires');
	}

	function showTargets(result) {
		const targets = Array.isArray(result?.collections) ? result.collections : [];
		const signature = JSON.stringify(targets);
		if (signature === shownTargets) return;
		shownTargets = signature;
		const details = find('targets'), list = find('target-list');
		details.hidden = targets.length < 2;
		if (details.hidden) details.open = false;
		list.replaceChildren();
		if (details.hidden) return;
		find('target-count').textContent = t('共 ' + targets.length + ' 个已授权分类',targets.length+' granted collections');
		const names = new Set(), duplicates = new Set();
		for (const {collectionName} of targets) {
			if (names.has(collectionName)) duplicates.add(collectionName);
			names.add(collectionName);
		}
		for (const target of targets) {
			const row = document.createElement('li');
			const name = document.createElement('bdi');
			name.textContent = target.collectionName;
			row.append(name);
			if (duplicates.has(target.collectionName)) row.append(' · ' + target.collectionKey);
			if (target.isDefault) {
				const badge = document.createElement('strong');
				badge.textContent = t('默认','Default');
				row.append(badge);
			}
			if (target.enabled===false) row.append(t(' · 已关闭',' · Off'));
			list.append(row);
		}
	}

	function show(result, command) {
		const wasPaired = paired;
		paired = !!result.connected && !(result.expiresAt && Date.now() >= result.expiresAt);
		find('setup').hidden = paired;
		find('session').hidden = disconnect.hidden = !paired;
		showTargets(paired ? result : null);
		if (!paired) {
			showSuccessUntil = 0;
			const reason = result.connected ? 'expired' : result.lastReason || (command === 'disconnect' ? 'disconnected' : '');
			const summary = {
				expired:t('已到期 · 已关闭','Expired'),
				revoked:t('授权已关闭','Access revoked'),
				disconnected:t('已关闭','Disconnected'),
				disconnect_unconfirmed:t('浏览器已断开','Browser disconnected')
			}[reason] || (wasPaired ? t('已断开','Disconnected') : t('未开启','Off'));
			const message = {
				expired:t('本次授权已到期。继续使用请重新获取配对码。','Your session ended. Connect again in Zotero.'),
				revoked:t('Zotero 已结束本次授权，需要时可以重新配对。','This session ended in Zotero. Connect again when needed.'),
				disconnected:t('已停止接收任务，已保存的文献会保留。','Collection stopped. Saved items stay in Zotero.'),
				disconnect_unconfirmed:t('未能确认 Zotero 已关闭授权，请在 Zotero 的「工具」菜单中检查。','Check the Agent menu in Zotero to confirm disconnection.')
			}[reason];
			const warning = reason === 'disconnect_unconfirmed';
			tell(label, summary, warning ? 'attention' : '');
			tell(feedback, lastError || message || '', lastError || warning ? 'attention' : '');
			find('collection').textContent = find('expiry').textContent = '';
			return;
		}
		input.value = '';
		lastError = '';
		if (command === 'pair') showSuccessUntil = Date.now() + 8000;
		find('collection').textContent = result.collectionName;
		find('expiry').textContent = result.expiresAt ? expiry(result.expiresAt) : result.mode==='remember'?t('已记住浏览器','Remembered browser'):t('退出 Zotero 后断开','Until Zotero quits');
		let status = t('已开启 · 等待任务','Connected · Ready');
		let hint = t('现在可以让本机 Agent 收藏论文了。请保持 Zotero 和浏览器运行。','Ready to save papers. Keep Zotero and your browser open.');
		let mode = 'on';
		if (result.progress === 'offline' || result.progress === 'check_target') {
			mode = 'attention';
			status = result.progress === 'offline' ? t('已配对 · Zotero 未连接','Paired · Zotero offline') : t('已配对 · 请检查分类','Paired · Check collection');
			hint = result.progress === 'offline' ? t('暂时无法接收任务。请确认 Zotero 正在运行。','Open Zotero to receive tasks.')
				: t('收藏已暂停。请在 Zotero 检查目标分类是否可写。','Check collection permissions in Zotero.');
		}
		else if (result.progress === 'running') {
			status = t('已开启 · 正在收藏','Connected · Saving');
			hint = t('正在保存文献。关闭授权后，已开始写入的内容仍可能保存。','An item is being saved. A write in progress may finish after disconnecting.');
		}
		else if (result.paused || result.idle) {
			status = t('收藏已暂停','Collection paused');hint=t('在侧栏恢复收藏或重新开启分类。','Resume or turn on a collection in the sidebar.');
		}
		else if (result.waiting === 'access_denied') {
			mode = 'attention';
			status = t('已开启 · 网站拒绝访问','Connected · Access denied');
			hint = t('请在此浏览器打开论文页，检查网络和访问权限。恢复访问后可让 Agent 继续原任务。其他文献仍可收藏。','Open the article and check access. Ask Agent to resume once access is restored.');
		}
		else if (result.waiting === 'verification_required' || result.waiting === 'login_required') {
			mode = 'attention';
			const action = result.waiting === 'verification_required' ? t('验证','verification') : t('登录','sign-in');
			status = t('已开启 · 等待','Waiting for ') + action;
			hint = t('请在此浏览器完成网站' + action + '，回到论文页后让 Agent 继续原任务。','Complete '+action+' in your browser and ask Agent to resume.');
		}
		else if (result.progress !== 'connected') {
			mode = 'attention';
			status = t('已配对 · 正在连接','Paired · Connecting');
			hint = t('正在确认 Zotero 授权，请稍候。','Checking access in Zotero.');
		}
		tell(label, status, mode);
		tell(feedback, Date.now() < showSuccessUntil && mode === 'on' ? t('配对成功，Agent 收藏已开启。','Browser connected. Agent is ready.') : '');
		tell(find('guidance'), hint);
	}

	async function update(command) {
		const checking = command === 'status';
		if (pending || (checking && polling)) return;
		const current = ++revision;
		if (checking) polling = true;
		else {
			pending = true;
			connect.disabled = disconnect.disabled = true;
			input.readOnly = true;
			lastError = '';
			tell(feedback, command === 'pair' ? t('正在配对…','Connecting…') : t('正在关闭授权…','Disconnecting…'));
		}
		try {
			const request = {type:'paperloop-agent-settings', command};
			if (command === 'pair') {
				request.code = input.value.trim().toUpperCase();
				if (!/^[A-F0-9]{8}$/.test(request.code)) {
					lastError = t('请输入 Zotero 显示的 8 位配对码。','Enter the 8-character code from Zotero.');
					tell(feedback, lastError, 'attention');
					input.select();
					return;
				}
				input.value = '';
			}
			const result = await browser.runtime.sendMessage(request);
			if (current !== revision) return;
			if (!result?.ok) {
				if (result?.error === 'STORAGE_FAILED') {
					paired = false;
					lastError = '';
					input.value = '';
					find('setup').hidden = find('session').hidden = disconnect.hidden = true;
					tell(label, t('浏览器本地存储不可用','Browser storage unavailable'), 'attention');
					tell(feedback, t('请检查浏览器本地存储和配置路径是否可写，再重新加载 PaperLoop 扩展。如已授权，请先在 Zotero 中关闭授权。','Check browser storage permissions and reload PaperLoop. Revoke any active grant in Zotero first.'), 'attention');
					return;
				}
				if (command !== 'pair') throw new Error('STATUS_UNAVAILABLE');
				lastError = ['BAD_CODE','PAIRING_REQUIRED'].includes(result?.error)
					? t('配对码无效或已过期，请在 Zotero 重新获取。','Invalid or expired pairing code. Request another in Zotero.')
					: t('未能配对，请确认 Zotero 正在运行并已更新 PaperLoop。','Open Zotero and check for PaperLoop updates.');
				tell(feedback, lastError, 'attention');
				input.focus();
				return;
			}
			show(result, command);
			if (focusOnOpen) {
				focusOnOpen = false;
				if (!paired && !pending) input.focus({preventScroll:true});
			}
		}
		catch (_) {
			if (current !== revision) return;
			tell(label, t('状态待确认','Status unknown'), 'attention');
			tell(feedback, command === 'disconnect' ? t('无法确认是否已关闭，请在 Zotero 工具菜单中检查授权。','Check the Agent menu in Zotero to confirm disconnection.')
				: t('暂时无法读取状态，请重新加载扩展选项页。','Unable to read the status. Reload the page.'), 'attention');
		}
		finally {
			if (checking) polling = false;
			else {
				pending = false;
				input.readOnly = false;
				connect.disabled = disconnect.disabled = false;
			}
		}
	}

	function openAnchor() {
		if (location.hash !== '#paperloop-agent') return;
		// Preferences initializes the General pane asynchronously. It is selected
		// by default on first load, but a reused tab may still show Advanced.
		if (globalThis.Zotero_Preferences?.pane?.general) Zotero_Preferences.selectPane('general');
		panel.scrollIntoView({block:'start'});
		focusOnOpen = true;
		update('status');
	}
	find('form').addEventListener('submit', event => { event.preventDefault(); update('pair'); });
	disconnect.addEventListener('click', () => update('disconnect'));
	window.addEventListener('hashchange', openAnchor);
	document.addEventListener('visibilitychange', () => { if (!document.hidden) update('status'); });
	if (location.hash === '#paperloop-agent') {
		openAnchor();
		globalThis.Zotero?.initDeferred?.promise?.then(openAnchor, () => {});
	}
	else update('status');
	setInterval(() => { if (!document.hidden) update('status'); }, 5000);
})();
