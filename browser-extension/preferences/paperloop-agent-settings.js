(() => {
	const panel = document.getElementById('paperloop-agent');
	const find = id => document.getElementById('paperloop-agent-' + id);
	const label = find('status'), feedback = find('feedback');
	const input = find('code'), connect = find('connect'), disconnect = find('disconnect');
	let paired = false, pending = false, polling = false, revision = 0;
	let lastError = '', showSuccessUntil = 0, focusOnOpen = false;
	let shownTargets = '';

	function tell(node, text, mode = '') {
		if (node.textContent !== text) node.textContent = text;
		node.dataset.mode = mode;
		node.hidden = !text;
	}

	function expiry(timestamp) {
		const date = new Date(timestamp);
		if (!Number.isFinite(date.getTime())) return '请在 Zotero 查看授权期限';
		const clock = date.toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit', hour12:false});
		return (date.toDateString() === new Date().toDateString() ? '今天 ' : '明天 ') + clock + ' 自动关闭';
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
		find('target-count').textContent = '共 ' + targets.length + ' 个已授权分类';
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
				badge.textContent = '默认';
				row.append(badge);
			}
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
				expired:'已到期 · 已关闭',
				revoked:'授权已关闭',
				disconnected:'已关闭',
				disconnect_unconfirmed:'浏览器已断开'
			}[reason] || (wasPaired ? '已断开' : '未开启');
			const message = {
				expired:'本次授权已到期。继续使用请重新获取配对码。',
				revoked:'Zotero 已结束本次授权，需要时可以重新配对。',
				disconnected:'已停止接收任务，已保存的文献会保留。',
				disconnect_unconfirmed:'未能确认 Zotero 已关闭授权，请在 Zotero 的「工具」菜单中检查。'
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
		find('expiry').textContent = expiry(result.expiresAt);
		let status = '已开启 · 等待任务';
		let hint = '现在可以让本机 Agent 收藏论文了。请保持 Zotero 和浏览器运行。';
		let mode = 'on';
		if (result.progress === 'offline' || result.progress === 'check_target') {
			mode = 'attention';
			status = result.progress === 'offline' ? '已配对 · Zotero 未连接' : '已配对 · 请检查分类';
			hint = result.progress === 'offline' ? '暂时无法接收任务。请确认 Zotero 正在运行，重启后需要重新配对。'
				: '收藏已暂停。请在 Zotero 检查目标分类是否可写。';
		}
		else if (result.progress === 'running') {
			status = '已开启 · 正在收藏';
			hint = '正在保存文献。关闭授权后，已开始写入的内容仍可能保存。';
		}
		else if (result.waiting === 'access_denied') {
			mode = 'attention';
			status = '已开启 · 网站拒绝访问';
			hint = '请在此浏览器打开论文页，检查网络和访问权限。恢复访问后可让 Agent 继续原任务。其他文献仍可收藏。';
		}
		else if (result.waiting === 'verification_required' || result.waiting === 'login_required') {
			mode = 'attention';
			const action = result.waiting === 'verification_required' ? '验证' : '登录';
			status = '已开启 · 等待' + action;
			hint = '请在此浏览器完成网站' + action + '，回到论文页后让 Agent 继续原任务。';
		}
		else if (result.progress !== 'connected') {
			mode = 'attention';
			status = '已配对 · 正在连接';
			hint = '正在确认 Zotero 授权，请稍候。';
		}
		tell(label, status, mode);
		tell(feedback, Date.now() < showSuccessUntil && mode === 'on' ? '配对成功，Agent 收藏已开启。' : '');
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
			tell(feedback, command === 'pair' ? '正在配对…' : '正在关闭授权…');
		}
		try {
			const request = {type:'paperloop-agent-settings', command};
			if (command === 'pair') {
				request.code = input.value.trim().toUpperCase();
				if (!/^[A-F0-9]{8}$/.test(request.code)) {
					lastError = '请输入 Zotero 显示的 8 位配对码。';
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
					tell(label, '浏览器本地存储不可用', 'attention');
					tell(feedback, '请检查浏览器本地存储和配置路径是否可写，再重新加载 PaperLoop 扩展。如已授权，请先在 Zotero 中关闭授权。', 'attention');
					return;
				}
				if (command !== 'pair') throw new Error('STATUS_UNAVAILABLE');
				lastError = ['BAD_CODE','PAIRING_REQUIRED'].includes(result?.error)
					? '配对码无效或已过期，请在 Zotero 重新获取。'
					: '未能配对，请确认 Zotero 正在运行并已更新 PaperLoop。';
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
			tell(label, '状态待确认', 'attention');
			tell(feedback, command === 'disconnect' ? '无法确认是否已关闭，请在 Zotero 工具菜单中检查授权。'
				: '暂时无法读取状态，请重新加载扩展选项页。', 'attention');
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
