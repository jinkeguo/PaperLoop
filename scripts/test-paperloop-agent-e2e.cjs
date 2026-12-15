'use strict';
// Run only with the disposable Zotero harness. No live publisher or personal profile.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const {X509Certificate,createHash}=require('node:crypto');
const {execFile,execFileSync} = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const repo = path.resolve(__dirname, '..');
const root = process.argv[2] && path.resolve(process.argv[2]);
const articleURL = 'https://www.sciencedirect.com/science/article/pii/S0957417424010339';
const pdfURL = articleURL + '/pdfft?download=true';
const doi = '10.5555/paperloop-agent-isolated-2026';
const title = 'PaperLoop isolated Agent collection article';
const login = `<!doctype html><html><head><meta charset="utf-8"><title>Sign in - ScienceDirect</title></head>
<body><main><h1>Sign in to access this article</h1><form><input type="password"></form></main></body></html>`;
const article = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<link rel="canonical" href="${articleURL}"><meta name="citation_title" content="${title}">
<meta name="citation_author" content="Fixture, Alice"><meta name="citation_publication_date" content="2026/05/21">
<meta name="citation_journal_title" content="Journal of Controlled Tests">
<meta name="citation_volume" content="12"><meta name="citation_firstpage" content="12">
<meta name="citation_lastpage" content="16"><meta name="citation_doi" content="${doi}">
<meta name="citation_pdf_url" content="${pdfURL}"></head>
<body><article><h1>${title}</h1><p>Abstract. A controlled integration fixture for PaperLoop.</p>
<a href="${pdfURL}">Download PDF</a></article></body></html>`;
const retryURL = articleURL.replace('S0957417424010339', 'S0957417424010340');
const staleURL = articleURL.replace('S0957417424010339','S0957417424010398');
const emptyArticle = '<!doctype html><html><head><title>Loading article</title></head><body>Loading</body></html>';
let staleLoads = 0, partialLoads = 0;
const retryPDF = retryURL + '/pdfft?download=true';
const retryDOI = '10.5555/paperloop-agent-pdf-auth-2026';
const retryTitle = 'PaperLoop isolated Agent article with restricted PDF';
const retryArticle = article.replaceAll(articleURL,retryURL).replaceAll(title,retryTitle).replaceAll(doi,retryDOI);
const viewerPII = 'S0957417424010341';
const viewerArticleURL = articleURL.replace('S0957417424010339',viewerPII);
const viewerEntry = viewerArticleURL + '/pdfft?isDTMRedir=true';
const temporaryMarker = 'isolated-viewer-link-only';
const viewerAsset = 'https://pdf.sciencedirectassets.com/123/1-s2.0-'+viewerPII+'/main.pdf?demo='+temporaryMarker;
const viewerDOI = '10.5555/paperloop-agent-viewer-2026';
const viewerTitle = 'PaperLoop isolated article with a browser PDF viewer';
// No citation_pdf_url. The only available link is the visible publisher button.
const viewerArticle = article.replace('<meta name="citation_pdf_url" content="'+pdfURL+'">','')
    .replace('<a href="'+pdfURL+'">Download PDF</a>','<a target="_blank" href="'+viewerEntry+'">View PDF</a>')
    .replaceAll(articleURL,viewerArticleURL).replaceAll(title,viewerTitle).replaceAll(doi,viewerDOI);
const cnkiURL = 'https://kns.cnki.net/kcms2/article/abstract?v=paperloop-agent-cnki-fixture';
const cnkiTitle = '知识网络中的文献收藏测试';
const cnkiGate = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>安全验证 - 中国知网</title></head>
<body><main><h1>请完成安全验证</h1><p>请先完成验证，再查看文献。</p></main></body></html>`;
// Provide the native CNKI selectors as well as citation tags. Do not install or replace translators.
const cnkiArticle = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${cnkiTitle} - 中国知网</title>
<meta name="citation_title" content="${cnkiTitle}"><meta name="citation_author" content="测试作者">
<meta name="citation_journal_title" content="文献测试学报"><meta name="citation_publication_date" content="2026/10/06">
<meta name="citation_volume" content="12"><meta name="citation_issue" content="3">
<meta name="citation_firstpage" content="1"><meta name="citation_lastpage" content="6"></head>
<body><div class="doc-top"><div class="wx-tit"><h1>${cnkiTitle}</h1></div><div class="top-tip">文献测试学报. 2026,12(3):1-6</div>
<div id="authorpart"><span><a>测试作者</a></span></div></div><div class="main"><div class="container">
<div class="abstract-text">模拟文献详情，用于测试收藏恢复和网页快照。</div><div class="keywords"><a>测试关键词;</a></div></div></div>
<input type="hidden" id="paramdbcode" value="CJFD"><input type="hidden" id="paramdbname" value="CJFD2026">
<input type="hidden" id="paramfilename" value="PAPERLOOPAGENT2026"></body></html>`;

// A complete, one-page PDF, so Zotero can import, index and reopen the attachment.
function fixturePDF(label='PaperLoop isolated PDF') {
    const stream = 'BT /F1 12 Tf 36 160 Td ('+label+') Tj ET\n';
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        `<< /Length ${stream.length} >>\nstream\n${stream}endstream`
    ];
    let data = '%PDF-1.4\n', xref = 'xref\n0 6\n0000000000 65535 f \n';
    for (const [index, object] of objects.entries()) {
        xref += String(data.length).padStart(10, '0') + ' 00000 n \n';
        data += `${index+1} 0 obj\n${object}\nendobj\n`;
    }
    return Buffer.from(data + xref + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${data.length}\n%%EOF\n`, 'ascii');
}

const report = {ok:false, tests:[]};
let stage = 'validate isolated root', context, browserProfile, guard, publisher, ready, rootVerified = false;
let loggedIn = false, loginRequests = 0, articleRequests = 0, pdfRequests = 0;
let verified = false, pdfAuthorized = false, htmlDownloads = 0, retryDownloads = 0, pdfImports = 0;
let scopedCreates = 0, genericCreates = 0;
let authenticatedPDF = 0, autoOpened = 0, leakedFixture = false;
let viewerNavigations=0, viewerFetches=0, directEntryFetches=0, viewerImport=null, leakedViewerURL=false;
const viewerBytes=fixturePDF('PaperLoop viewer '+viewerPII);
const fixtureCookie = 'paperloop_demo=isolated_mock_access';
class TestFailure extends Error {}
function check(condition, label) {
    if (!condition) throw new TestFailure(label);
    report.tests.push(label);
}
function readJSON(file) { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
function fixedCode(value) {
    return typeof value === 'string' && /^[A-Za-z_]{1,50}$/.test(value) ? value : 'unknown';
}
async function cli(command, args = []) {
    const script = path.join(repo, 'cli', 'paperloop-agent.ps1');
    const result = await new Promise(resolve => {
        execFile('powershell.exe', ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
            '-File',script,command,'-ProfilePath',ready.profilePath,...args],
        {windowsHide:true,timeout:165000,encoding:'utf8'}, (error, output) => resolve({error,output}));
    });
    let json;
    try { json = JSON.parse(result.output.replace(/^\uFEFF/, '')); }
    catch (_) { throw new TestFailure(command + ' returned invalid JSON or timed out'); }
    if (!json.ok || (result.error && result.error.code !== 2)) {
        throw new TestFailure(command + ' failed with ' + fixedCode(json.error));
    }
    return json;
}
async function main() {
    if (!root || !fs.existsSync(root) || !fs.existsSync(path.join(root, 'profile'))) {
        throw new TestFailure('Expected an isolated Zotero root with a profile subdirectory');
    }
    const realRoot = fs.realpathSync(root);
    if(!/^paperloop-native-test-[a-f0-9-]+$/.test(path.basename(realRoot)) ||
        path.dirname(realRoot)!==fs.realpathSync(path.join(repo,'paperloop-release')))
        throw new TestFailure('Expected a generated native test directory');
    const extension = path.join(realRoot, 'browser-extension');
    if (!fs.existsSync(path.join(extension,'manifest.json'))) throw new TestFailure('Missing extracted extension package');
    const realProfile = fs.realpathSync(path.join(root, 'profile'));
    if (path.dirname(realProfile) !== realRoot || path.basename(realProfile) !== 'profile' ||
        !fs.existsSync(path.join(realRoot, 'data')) || !fs.existsSync(path.join(realProfile, 'user.js'))) {
        throw new TestFailure('Refusing a non-isolated profile');
    }
    rootVerified = true;
    stage = 'wait for isolated Zotero';
    const readyPath = path.join(root, 'agent-ready.json');
    for (let i = 0; i < 240; i++) {
        try { ready = readJSON(readyPath); break; } catch (_) { await delay(500); }
    }
    if (!ready || !/^[A-F0-9]{8}$/.test(ready.code) || !Number.isInteger(ready.port) ||
        ready.port < 1 || ready.port > 65535 || ready.port === 23119 ||
        !Number.isInteger(ready.libraryID) || !/^[A-Z0-9]{8}$/.test(ready.collectionKey) ||
        fs.realpathSync(ready.profilePath) !== realProfile) throw new TestFailure('Invalid isolated ready file');
    const config = readJSON(path.join(realProfile, 'paperloop-cli.json'));
    check(config.host === '127.0.0.1' && config.port === ready.port && config.path === '/paperloop/cli/v1',
        'CLI and test harness refer to the same isolated loopback port');
    const base = 'http://127.0.0.1:' + ready.port + '/';
    const native = async (endpoint, payload, useCLI = false) => {
        const response = await fetch(base + endpoint, {
            method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
            headers:{'Content-Type':'application/json','Zotero-Allowed-Request':'1',
                ...(useCLI ? {'X-PaperLoop-CLI-Token':config.token} : {})},
            body:JSON.stringify(payload)
        });
        if (!response.ok) throw new TestFailure(endpoint + ' returned HTTP ' + response.status);
        return response.json();
    };
    const list = async (collectionKey=ready.collectionKey) => (await native('paperloop/cli/v1', {
        action:'list',libraryID:ready.libraryID,collectionKey
    },true)).rows;
    const original = await list();
    check(!original.some(row => [title,retryTitle,cnkiTitle,viewerTitle].includes(row.title)), 'Test collection is free of all controlled articles');
    const before = await cli('status');
    check(before.enabled && !before.paired && before.libraryID === ready.libraryID &&
        before.collectionKey === ready.collectionKey, 'CLI sees the authorized collection before pairing');

    stage = 'launch isolated Edge';
    let chromium;
    try { ({chromium} = require('playwright')); }
    catch (_) {
        ({chromium} = require(path.join(process.env.USERPROFILE, '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')));
    }
    // Use a real, loopback-only HTTPS fixture. Playwright's route.fulfill runs
    // before the browser's network stack adds HttpOnly cookies to requests.
    // The key is ephemeral and trusted only in this throwaway Edge process.
    stage = 'create isolated HTTPS fixture';
    const key=path.join(root,'tmp','demo.key'),cert=path.join(root,'tmp','demo.pem');
    const configFile=path.join(root,'tmp','demo.cnf');
    fs.writeFileSync(configFile,'[req]\ndistinguished_name=dn\n[dn]\n');
    execFileSync('openssl',['req','-config',configFile,'-x509','-newkey','rsa:2048','-nodes','-days','1',
        '-subj','/CN=paperloop-fixture.invalid','-keyout',key,'-out',cert],{windowsHide:true,stdio:'ignore'});
    const spki=new X509Certificate(fs.readFileSync(cert)).publicKey.export({type:'spki',format:'der'});
    const pin=createHash('sha256').update(spki).digest('base64');
    publisher=https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)},(req,res)=>{
        const url='https://'+req.headers.host+req.url;
        const mockLogin=req.headers.cookie?.split('; ').includes(fixtureCookie);
        const send=(type,body)=>{res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(body);};
        const html=body=>send('text/html; charset=utf-8',body);
        if(req.method==='GET'){
            if(url===articleURL){
                if(loggedIn&&mockLogin){articleRequests++;return html(article);}
                loginRequests++;return html(login);
            }
            if(url===pdfURL&&loggedIn){
                pdfRequests++;
                if(!mockLogin)return html(login);
                authenticatedPDF++;return send('application/pdf',fixturePDF());
            }
            if(url===staleURL){staleLoads++;return html(emptyArticle);}
            if(url===retryURL){
                autoOpened++;
                if(mockLogin && req.headers['sec-fetch-dest']==='document' && ++partialLoads===1) return html(emptyArticle);
                return html(mockLogin ? retryArticle : login);
            }
            if(url===retryPDF){
                if(!pdfAuthorized||!mockLogin){htmlDownloads++;return html(login);}
                retryDownloads++;return send('application/pdf',fixturePDF());
            }
            if(url===viewerArticleURL)return html(mockLogin ? viewerArticle : login);
            if(url===viewerEntry){
                if(req.headers['sec-fetch-mode']!=='navigate'||req.headers['sec-fetch-dest']!=='document'){
                    directEntryFetches++;
                    return html('<!doctype html><title>View PDF in a browser tab</title>');
                }
                if(!mockLogin)return html(login);
                viewerNavigations++;
                res.writeHead(302,{Location:viewerAsset,'Cache-Control':'no-store'});return res.end();
            }
            if(url===viewerAsset&&viewerNavigations){
                if(req.headers['sec-fetch-mode']!=='navigate')viewerFetches++;
                return send('application/pdf',viewerBytes);
            }
        }
        res.writeHead(404);res.end();
    });
    // No DNS lookups, forwarding or upstream connections. The allowlisted
    // fixture is served by the in-process test server on this same socket.
    guard = http.createServer((req, res) => { res.writeHead(403); res.end(); });
    guard.on('connect', (req, socket, head) => {
        if(!['www.sciencedirect.com:443','pdf.sciencedirectassets.com:443'].includes(req.url))return socket.destroy();
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if(head.length)socket.unshift(head);
        publisher.emit('connection',socket);
    });
    guard.listen(0, '127.0.0.1');
    await once(guard, 'listening');
    browserProfile = fs.mkdtempSync(path.join(realRoot, 'e-'));
    stage='launch isolated Edge';
    context = await chromium.launchPersistentContext(browserProfile, {
        executablePath: process.env.PAPERLOOP_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless:true, ignoreDefaultArgs:['--disable-extensions'], timeout:25000,
        args:['--headless=new','--disable-background-networking','--disable-quic',
            '--ignore-certificate-errors-spki-list='+pin,
            '--disable-extensions-except='+extension,'--load-extension='+extension,
            '--proxy-server=http://127.0.0.1:'+guard.address().port,
            '--proxy-bypass-list=<-loopback>;127.0.0.1:'+ready.port]
    });
    context.setDefaultTimeout(15000);
    await context.route(/^https?:\/\//, async route => {
        const request = route.request(), url = request.url();
        if (url === base+'connector/paperloop/add-pdf' && request.method() === 'POST') {
            pdfImports++;
            const upload=request.postDataJSON();
            if(upload?.url===viewerArticleURL)viewerImport={itemKey:upload.itemKey,libraryID:upload.libraryID};
        }
        if (url === base+'connector/paperloop/agent-create' && request.method() === 'POST') scopedCreates++;
        if (url === base+'connector/saveItems' && request.method() === 'POST') genericCreates++;
        if (url.startsWith(base+'connector/') || url === base+'paperloop/agent/v1') {
            if (request.postData()?.includes('isolated_mock_access')) leakedFixture = true;
            if (request.postData()?.includes(temporaryMarker)) leakedViewerURL = true;
            return route.continue();
        }
        const html = body => route.fulfill({status:200,contentType:'text/html; charset=utf-8',
            headers:{'Cache-Control':'no-store'},body});
        if ([articleURL,pdfURL,staleURL,retryURL,retryPDF,viewerArticleURL,viewerEntry,viewerAsset].includes(url)
            && request.method()==='GET') return route.continue();
        if (url === cnkiURL && request.method() === 'GET') return html(verified ? cnkiArticle : cnkiGate);
        return route.abort('blockedbyclient');
    });
    stage = 'connect product extension to isolated Zotero';
    const isWorker = worker => worker.url().endsWith('/background-worker.js');
    const worker = context.serviceWorkers().find(isWorker) ||
        await context.waitForEvent('serviceworker',{predicate:isWorker,timeout:15000});
    const catalog = await worker.evaluate(async url => {
        await Zotero.initDeferred.promise;
        await Zotero.Prefs.set('connector.url',url);
        await Zotero.Connector.ping({});
        const metadata = await Zotero.Connector.callMethod('getTranslators',{});
        await Zotero.Translators.loadNewMetadata(metadata,true,false);
        return {local:Zotero.Prefs.get('connector.url') === url,
            cnki:metadata.some(t => t.translatorID==='5c95b67b-41c5-4f55-b71a-48d5d7183063' && t.lastUpdated==='2026-05-06 05:49:57'),
            embedded:metadata.some(t => t.label === 'Embedded Metadata')};
    },base);
    check(catalog.local && catalog.embedded, 'Real extension loads Embedded Metadata from isolated Zotero');
    const supplied=await worker.evaluate(async articleURL=>{
        const codes=[];
        for(const id of ['5c95b67b-41c5-4f55-b71a-48d5d7183063','7b6b135a-ed39-4d90-8e38-65516671c5bc']){
            const t=await Zotero.Translators.get(id);
            const bytes=new TextEncoder().encode(await Zotero.Translators.getCodeForTranslator(t));
            codes.push([...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join(''));
        }
        const [rows,proxies]=await Zotero.Translators.getWebTranslatorsForLocation(articleURL,articleURL);
        return {codes,first:rows[0]?.label,count:rows.filter(t=>t.label==='CNKI').length,aligned:proxies.length===rows.length};
    },cnkiURL);
    check(supplied.codes[0]==='12531c118225b7e8f3fcd6019425f89cb3896381d60fe63598c88c1b605f0180'
        &&supplied.codes[1]==='32af8affe5d62403dceac2061ec4767ad23d612c438ab0e82be96eb9c6377561',
        'Browser received both supplied CNKI sources without a downgrade');
    check(supplied.first==='CNKI'&&supplied.count===1&&supplied.aligned,
        catalog.cnki?'The local CNKI source is preferred once':'Bundled CNKI leads detection when absent from Zotero');
    stage = 'pair in extension preferences';
    // Exercise the optional manual-code fallback separately from live discovery.
    const prefs = await context.newPage();
    await prefs.goto(new URL('preferences/preferences.html#paperloop-agent',worker.url()).href);
    await prefs.waitForURL(new URL('preferences/preferences.html#paperloop-agent',worker.url()).href);
    const statusLabel=prefs.locator('#paperloop-agent-status');
    await prefs.locator('#paperloop-agent-code').waitFor({state:'visible'});
    check(before.phase==='pairing' && !!before.pairingExpiresAt && (await statusLabel.innerText()).includes('未开启'),
        'Generating a code alone leaves collection off and exposes a five-minute pairing deadline');
    await prefs.locator('#paperloop-agent-code').fill(ready.code);
    await prefs.locator('#paperloop-agent-connect').click();
    await prefs.locator('#paperloop-agent-disconnect').waitFor({state:'visible'});
    const paired = await cli('status');
    check(paired.enabled && paired.paired && paired.connected && paired.libraryID === ready.libraryID &&
        paired.collectionKey === ready.collectionKey, 'Options-page pairing connects the browser to the authorized collection');
    check(await prefs.locator('#paperloop-agent-code').inputValue() === '', 'One-time pairing code cleared from the form');
    check((await statusLabel.innerText()).includes('已开启') && (await prefs.locator('#paperloop-agent-expiry').innerText()).includes('退出 Zotero 后断开')
        && (await prefs.locator('#paperloop-agent-feedback').innerText()).includes('配对成功'),
        'Options explicitly confirm activation and the end of this Zotero session');
    check(paired.phase==='ready' && paired.collections.length===2 && paired.collections.some(c=>c.isDefault && c.collectionKey===ready.collectionKey)
        && paired.collections.some(c=>!c.isDefault && c.collectionKey===ready.secondKey),'Same grant covers both selected collections with one default');
    await prefs.locator('#paperloop-agent-target-count').click();
    check(await prefs.locator('#paperloop-agent-target-list li').count()===2 &&
        (await prefs.locator('#paperloop-agent-target-list').innerText()).includes('Second Agent collection'),
        'Browser shows all authorized destinations');

    stage = 'verify that save-page never opens an absent article';
    const missingURL=articleURL.replace('S0957417424010339','S0957417424010355');
    const initialTabs=context.pages().length;
    const missing=await cli('save-page',['-Url',missingURL,'-WaitSeconds','16']);
    check(missing.state==='failed'&&missing.reason==='PAGE_NOT_OPEN'&&!missing.itemKey&&
        context.pages().length===initialTabs&&(await list()).length===original.length,
        'save-page refuses to create a tab or a citation when the article is not open');
    stage = 'collect from a controlled login page';
    const page = await context.newPage();
    await page.goto(articleURL,{waitUntil:'load'});
    check(loginRequests > 0 && await page.title() === 'Sign in - ScienceDirect', 'Publisher login fixture is visible');
    const blocked = await cli('save-page',['-Url',articleURL,'-Doi',doi,'-WaitSeconds','65']);
    if (!['login_required','verification_required'].includes(blocked.state)) {
        throw new TestFailure('Expected login pause, got ' + fixedCode(blocked.state) + ' ' + fixedCode(blocked.reason));
    }
    check(!blocked.itemKey && (await list()).length === original.length && !pdfRequests,
        'Login pause leaves the Zotero collection untouched');
    await prefs.bringToFront();
    await prefs.locator('#paperloop-agent-status').filter({hasText:'等待登录'}).waitFor({state:'visible'});
    check((await cli('status')).phase==='login_required' && (await worker.evaluate(()=>PaperLoopAgentUI.badge().text))==='?',
        'Publisher login pause reaches the browser badge, preferences and native status API');
    await page.bringToFront();
    stage = 'resume the same job on the controlled article';
    loggedIn = true;
    await context.addCookies([{name:'paperloop_demo',value:'isolated_mock_access',
        url:'https://www.sciencedirect.com/',secure:true,httpOnly:true,sameSite:'Lax'}]);
    const articlePage = context.pages().find(p => p.url() === articleURL) || await context.newPage();
    await articlePage.goto(articleURL,{waitUntil:'load'});
    check(articleRequests > 0 && await articlePage.title() === title, 'The same URL now shows the controlled article');
    const saved = await cli('save-page',['-Url',articleURL,'-Doi',doi,'-WaitSeconds','130']);
    if (saved.state !== 'saved') {
        throw new TestFailure('Resume returned ' + fixedCode(saved.state) + ' ' + fixedCode(saved.reason) +
            ' after ' + articleRequests + ' article and ' + pdfRequests + ' PDF requests');
    }
    check(saved.jobID === blocked.jobID && saved.libraryID === ready.libraryID &&
        saved.collectionKey === ready.collectionKey && !!saved.itemKey, 'Resume saved the same job in the authorized collection');
    const rows = await list();
    check(rows.length === original.length+1 && rows.some(r => r.itemKey === saved.itemKey && r.title === title),
        'Exactly one real article appeared in the target collection');
    const state = await native('connector/paperloop/state',{libraryID:ready.libraryID,itemKey:saved.itemKey});
    check(state.status === 'existing' && state.doi === doi && state.itemKey === saved.itemKey, 'Native parent DOI and key match the controlled article');
    check(pdfRequests > 0 && saved.hasPDF && state.hasPDF && !!state.pdfAttachmentKey,
        'Browser fetched the controlled PDF and Zotero confirmed its readable attachment');
    check(authenticatedPDF > 0,'Publisher fixture requires the browser login session before returning a PDF');
    stage = 'repeat the same article';
    const repeat = await cli('collect',['-Url',articleURL,'-Doi',doi,'-WaitSeconds','10']);
    check(repeat.jobID === saved.jobID && repeat.itemKey === saved.itemKey && repeat.state === 'saved' &&
        (await list()).length === rows.length, 'Duplicate collect reuses the job and parent without another article');
    stage = 'classify the original paper in a second authorized collection';
    const originalImports=pdfImports;
    const also=await cli('collect',['-Url',articleURL,'-CollectionKey',ready.secondKey,'-WaitSeconds','70']);
    const alsoRows=await list(ready.secondKey);
    check(also.state==='saved' && also.collectionKey===ready.secondKey && also.jobID!==saved.jobID &&
        also.itemKey===saved.itemKey && alsoRows.length===1 && alsoRows[0].itemKey===saved.itemKey &&
        (await list()).length===rows.length && pdfImports===originalImports,
        'One paper in two collections keeps the original item and needs no second PDF download');

    stage = 'pause and resume a CNKI verification page';
    const cnkiPage = await context.newPage();
    await cnkiPage.goto(cnkiURL,{waitUntil:'load'});
    check(await cnkiPage.title() === '安全验证 - 中国知网', 'CNKI verification fixture displayed at an article URL');
    const gate = await cli('collect',['-Url',cnkiURL,'-WaitSeconds','40']);
    if (gate.state !== 'verification_required') throw new TestFailure('CNKI gate returned ' + fixedCode(gate.state) + ' ' + fixedCode(gate.reason));
    check(!gate.itemKey && (await list()).length === rows.length,
        'CNKI verification does not create a citation for the challenge page');
    verified = true;
    await cnkiPage.goto(cnkiURL,{waitUntil:'load'});
    const cnkiSaved = await cli('resume',['-JobID',gate.jobID,'-WaitSeconds','100']);
    if (!['metadata_only','saved'].includes(cnkiSaved.state)) {
        throw new TestFailure('CNKI resume returned ' + fixedCode(cnkiSaved.state) + ' ' + fixedCode(cnkiSaved.reason));
    }
    const cnkiRows = await list();
    check(cnkiSaved.jobID === gate.jobID && cnkiSaved.collectionKey === ready.collectionKey &&
        cnkiRows.length === rows.length+1 && cnkiRows.some(r => r.itemKey === cnkiSaved.itemKey && r.title === cnkiTitle),
        'CNKI verification resume saves the correct article with the supplied translator available');
    const cnkiNative = await native('connector/paperloop/state',{libraryID:ready.libraryID,itemKey:cnkiSaved.itemKey});
    check(cnkiNative.status === 'existing' && cnkiNative.hasSnapshot && cnkiNative.snapshotAttachmentKey &&
        cnkiSaved.hasSnapshot && !cnkiNative.hasPDF && !cnkiSaved.hasPDF && cnkiSaved.state === 'metadata_only',
        'CNKI snapshot is present and the job accurately reports no PDF');

    stage = 'detect a login HTML response from a PDF endpoint';
    const importsBeforeLogin = pdfImports;
    const held = await cli('collect',['-Url',retryURL,'-Doi',retryDOI,'-CollectionKey',ready.secondKey,'-WaitSeconds','80']);
    if (held.state !== 'login_required' || !held.itemKey) {
        throw new TestFailure('Protected PDF returned ' + fixedCode(held.state) + ' ' + fixedCode(held.reason)
            + ' (retried=' + !!held.retried + ', document loads=' + partialLoads + ', article requests=' + autoOpened + ')');
    }
    check(held.retried && partialLoads===2 && held.nextAction==='sign_in',
        'A newly opened partial article reloads once before saving and keeps the PDF login prompt');
    const heldRows = await list(ready.secondKey);
    const heldNative = await native('connector/paperloop/state',{libraryID:ready.libraryID,itemKey:held.itemKey});
    check(htmlDownloads > 0 && pdfImports === importsBeforeLogin && !held.hasPDF && !heldNative.hasPDF &&
        !heldNative.pdfAttachmentKey && heldNative.doi === retryDOI,
        'HTTP 200 login HTML is never submitted as a PDF or reported as full text');
    check(held.collectionKey===ready.secondKey && heldRows.length===alsoRows.length+1 &&
        heldRows.some(r => r.itemKey === held.itemKey && r.title === retryTitle) &&
        !(await list()).some(r=>r.itemKey===held.itemKey),
        'PDF login pause preserves the citation only in the explicitly selected second collection');
    stage = 'resume authenticated download for the original parent';
    pdfAuthorized = true;
    const completed = await cli('save-page',['-Url',retryURL,'-Doi',retryDOI,'-CollectionKey',ready.secondKey,'-WaitSeconds','75']);
    if (completed.state !== 'saved') {
        throw new TestFailure('PDF retry returned ' + fixedCode(completed.state) + ' ' + fixedCode(completed.reason));
    }
    const fixedRows = await list(ready.secondKey);
    const fixedNative = await native('connector/paperloop/state',{libraryID:ready.libraryID,itemKey:held.itemKey});
    check(retryDownloads > 0 && pdfImports === importsBeforeLogin+1 && completed.hasPDF &&
        fixedNative.hasPDF && fixedNative.pdfAttachmentKey && fixedNative.doi === retryDOI,
        'Resume imports a real PDF exactly once after access is granted');
    check(completed.collectionKey===ready.secondKey && completed.jobID === held.jobID && completed.itemKey === held.itemKey &&
        fixedRows.length === heldRows.length && fixedRows.filter(r => r.title === retryTitle).length === 1 &&
        fixedNative.noteKey === heldNative.noteKey,
        'PDF resume keeps the original job, Zotero item and PaperLoop note without duplicating the article');
    stage = 'open the publisher PDF viewer from a visible link';
    const priorRows=await list(), priorImports=pdfImports;
    // Discard the test article in this disposable Edge profile. It remains
    // listed, but has no live document in which to run the translator.
    const stalePage=await context.newPage();
    await stalePage.goto(viewerArticleURL,{waitUntil:'load'});
    await prefs.bringToFront();
    const staleID=await worker.evaluate(async url=>{
        const [tab]=await chrome.tabs.query({url});
        if(!tab || tab.active || tab.incognito) return null;
        const old=await chrome.tabs.discard(tab.id);
        return old?.discarded ? old.id : null;
    },viewerArticleURL);
    check(Number.isInteger(staleID),'The isolated browser still lists the discarded article after its content script is gone');
    // Record only tab IDs in the isolated worker, even if the extension closes
    // its two temporary tabs before the CLI has finished reading job status.
    await worker.evaluate(([article,entry,asset])=>{
        const ids={};
        const watch=(id,change,tab)=>{
            if(tab.incognito)return;
            const url=change.url||tab.pendingUrl||tab.url;
            if(url===article)ids.article=id;
            if(url===entry||url===asset)ids.viewer=id;
        };
        const created=tab=>watch(tab.id,{},tab);
        chrome.tabs.onCreated.addListener(created);
        chrome.tabs.onUpdated.addListener(watch);
        globalThis.viewerTabs=()=>{
            chrome.tabs.onCreated.removeListener(created);
            chrome.tabs.onUpdated.removeListener(watch);
            return ids;
        };
    },[viewerArticleURL,viewerEntry,viewerAsset]);
    const viewed=await cli('collect',['-Url',viewerArticleURL,'-Doi',viewerDOI,'-WaitSeconds','110']);
    if(viewed.state!=='saved'||!viewed.itemKey||!viewed.hasPDF){
        throw new TestFailure('Viewer job returned '+fixedCode(viewed.state)+' '+fixedCode(viewed.reason)+
            ' after '+viewerNavigations+' navigations, '+directEntryFetches+' direct requests and '+viewerFetches+' asset fetches');
    }
    const tabIDs=await worker.evaluate(()=>globalThis.viewerTabs());
    const kept=await worker.evaluate(async id=>{
        const t=await chrome.tabs.get(id);
        return {url:t.url,discarded:t.discarded};
    },staleID);
    check(kept.discarded&&kept.url===viewerArticleURL&&tabIDs.article!==staleID,
        'Automatic collection leaves the inactive original tab alone and uses a fresh article tab');
    check(viewerNavigations===1&&viewerFetches>0&&Number.isInteger(tabIDs.article)&&
        Number.isInteger(tabIDs.viewer)&&tabIDs.viewer!==tabIDs.article,
        'A normal top-level View PDF navigation reaches the publisher redirect before the extension fetches the matching asset');
    const viewedRows=await list(), secondaryRows=await list(ready.secondKey);
    check(viewed.libraryID===ready.libraryID&&viewed.collectionKey===ready.collectionKey&&
        viewedRows.length===priorRows.length+1&&priorRows.every(old=>viewedRows.some(row=>row.itemKey===old.itemKey))&&
        viewedRows.filter(row=>row.itemKey===viewed.itemKey&&row.title===viewerTitle).length===1&&
        secondaryRows.length===fixedRows.length&&!secondaryRows.some(row=>row.itemKey===viewed.itemKey),
        'The viewer article appears exactly once in its original collection and never in the other collection');
    const viewedNative=await native('connector/paperloop/state',{libraryID:ready.libraryID,itemKey:viewed.itemKey});
    check(viewedNative.status==='existing'&&viewedNative.itemKey===viewed.itemKey&&viewedNative.doi===viewerDOI&&
        viewedNative.hasPDF&&/^[A-Z0-9]{8}$/.test(viewedNative.pdfAttachmentKey)&&pdfImports===priorImports+1,
        'Zotero confirms a single PDF import for the expected article DOI and item');
    const storage=path.join(realRoot,'data','storage',viewedNative.pdfAttachmentKey);
    const pdfs=fs.readdirSync(storage).filter(name=>/\.pdf$/i.test(name));
    check(pdfs.length===1&&fs.readFileSync(path.join(storage,pdfs[0])).equals(viewerBytes),
        'The stored PDF bytes exactly match the viewer article, not another article or an HTML response');
    check(viewerImport?.itemKey===viewed.itemKey&&viewerImport.libraryID===ready.libraryID&&
        !leakedViewerURL&&!JSON.stringify(viewed).includes(temporaryMarker),
        'The attachment carries the public article URL and the temporary viewer URL stays out of Zotero and CLI output');
    check(scopedCreates === 4 && genericCreates === 0,
        'Four article creations use only the authorized target, never the current selection');
    check(autoOpened > 0 && !leakedFixture, 'Worker opens an article with its browser session and keeps mock credentials out of Zotero');
    stage = 'hand off a persistently incomplete article after one refresh';
    const noItem = await cli('collect',['-Url',staleURL,'-WaitSeconds','45']);
    check(noItem.state==='unrecognized' && noItem.nextAction==='ask_user' && noItem.retried && !noItem.itemKey &&
        staleLoads===2 && scopedCreates===4 && genericCreates===0,
        'Two failed extractions return a handoff without a third load or a new Zotero item'
        + ' (' + fixedCode(noItem.state) + ', retried=' + !!noItem.retried + ', loads=' + staleLoads + ')');
    await prefs.bringToFront();
    await prefs.locator('#paperloop-agent-disconnect').click();
    await prefs.locator('#paperloop-agent-code').waitFor({state:'visible'});
    check(!(await cli('status')).enabled && (await statusLabel.innerText()).includes('已关闭') &&
        (await worker.evaluate(()=>PaperLoopAgentUI.badge().text))==='P',
        'Disconnect clears the toolbar state, confirms closure and revokes both collection grants');
    report.ok = true;
}

main().catch(error => {
    report.error = stage + (error instanceof TestFailure ? ': ' + error.message : ' failed (' + fixedCode(error.name) + ')');
    process.exitCode = 1;
}).finally(async () => {
    try { await context?.close(); } catch (_) {}
    publisher?.closeAllConnections();
    guard?.closeAllConnections();
    guard?.close();
    if (browserProfile && path.dirname(browserProfile) === fs.realpathSync(root) && /^e-[a-zA-Z0-9]{6}$/.test(path.basename(browserProfile))) {
        try { fs.rmSync(browserProfile,{recursive:true,force:true,maxRetries:4,retryDelay:180}); } catch (_) {}
    }
    if (rootVerified) {
        const file = path.join(root,'agent-e2e.json');
        fs.writeFileSync(file+'.tmp',JSON.stringify(report,null,2));
        fs.renameSync(file+'.tmp',file);
    }
    console.log(JSON.stringify(report));
});
