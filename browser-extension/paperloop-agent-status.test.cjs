'use strict';
// Exercise the packaged worker's actual message handlers, with no real database,
// publisher or personal extension profile.
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const read = name => fs.readFileSync(__dirname + '/' + name, 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const options = 'chrome-extension://' + 'a'.repeat(32) + '/preferences/preferences.html';

async function worker(fault) {
	let listener, wake, job, waiting = null;
	const requests = [];
	let acknowledgeFirstClaim;
	const firstClaim = new Promise(resolve => { acknowledgeFirstClaim=resolve; });
	const db = {transaction(store, mode) {
		assert.equal(store, 'sessions');
		const tx = {objectStore:() => ({get:() => ({}), put:() => ({}), delete:() => ({})})};
		queueMicrotask(() => fault === 'write' && mode === 'readwrite' ? tx.onabort() : tx.oncomplete());
		return tx;
	}};
	const env = {
		Zotero:{initDeferred:{promise:Promise.resolve()}, Prefs:{get:() => 'http://127.0.0.1:24120/'}},
		chrome:{
			runtime:{id:'test', getURL:() => options, onMessage:{addListener:fn => { listener=fn; }}},
			tabs:{query:async() => []}, alarms:{clear(){}, create(){}, onAlarm:{addListener(){}}}
		},
		crypto:webcrypto, TextEncoder, AbortController, setTimeout, clearTimeout,
		setInterval:fn => { wake=fn; },
		indexedDB:{open() {
			if (fault === 'throw') throw new Error('private profile path');
			const req={result:db, error:new Error('private profile path')};
			queueMicrotask(() => fault === 'open' ? req.onerror() : fault === 'blocked' ? req.onblocked() : req.onsuccess());
			return req;
		}},
		PaperLoopRunAgentJob:async() => ({state:'access_denied',reason:'ACCESS_DENIED'}),
		fetch:async(_, init) => {
			const data=JSON.parse(init.body), request=data.payload ? JSON.parse(data.payload) : data;
			requests.push(request.action);
			const response = {ok:true, waiting, expiresAt:Date.now()+100000};
			if (request.action === 'claim') { response.job=job; job=null; acknowledgeFirstClaim(); }
			return {ok:true, json:async() => response};
		}
	};
	vm.runInNewContext(read('paperloop-agent-worker.js'), env);
	const send = (command, sidebar=false) => new Promise(resolve => {
		const from={id:'test', frameId:0, url:sidebar ? 'https://example.org' : options, tab:{}};
		assert.equal(listener({type:'paperloop-agent-'+(sidebar?'indicator':'settings'),
			command, code:'ABCDEF12'}, from, resolve), true);
	});
	await flush();
	return {send, requests, firstClaim, badge:env.PaperLoopAgentUI.badge, run:async notice => {
		job={id:'one',lease:'lease'};
		waiting=notice;
		await wake();
	}};
}

async function settings(result) {
	const nodes = new Map();
	const get = id => {
		if (!nodes.has(id)) nodes.set(id,{dataset:{}, addEventListener(){}, replaceChildren(){}});
		return nodes.get(id);
	};
	vm.runInNewContext(read('preferences/paperloop-agent-settings.js'),{
		document:{getElementById:get, addEventListener(){}}, window:{addEventListener(){}},
		location:{hash:''}, setInterval(){}, browser:{runtime:{sendMessage:async() => result}}
	});
	await flush();
	return name => get('paperloop-agent-'+name);
}

(async() => {
	for (const failure of ['throw','open','blocked','write']) {
		const w=await worker(failure);
		const result=await w.send('pair');
		assert.equal(result.error,'STORAGE_FAILED');
		assert.equal((await w.send('status')).error,'STORAGE_FAILED');
		assert.equal((await w.send('status',true)).phase,'storage_failed');
		assert.match(w.badge().title,/本地存储不可用/);
		assert.deepEqual(w.requests,failure==='write'?['pair','disconnect']:[]);
		const ui=await settings(result);
		assert.equal(ui('setup').hidden,true);
		assert.match(ui('status').textContent,/本地存储不可用/);
		assert.match(ui('feedback').textContent,/配置路径.*重新加载/);
	}
	const w=await worker();
	assert.equal((await w.send('pair')).connected,true);
	await w.firstClaim;
	await flush();
	for (const [notice,phase] of [['access_denied','access_denied'],['login_required','login'],['verification_required','verification'],[null,'on']]) {
		await w.run(notice);
		assert.equal(w.requests.at(-1),'report');
		assert.equal((await w.send('status',true)).phase, phase);
		if (phase==='access_denied') {
			assert.match(w.badge().title,/网站拒绝访问/);
			const ui=await settings({ok:true,connected:true,progress:'connected',waiting:notice});
			assert.match(ui('status').textContent,/网站拒绝访问/);
			assert.match(ui('guidance').textContent,/打开论文页.*网络和访问权限.*继续原任务/);
		}
	}
	assert.equal(w.requests.filter(action=>action==='report').length,4);
	console.log('Agent worker and settings: storage errors, rollback, access denial, priority and clearing passed');
})().catch(error => {console.error(error); process.exitCode=1;});
