'use strict';
// Windows PowerShell 5.1 client against a loopback fixture with a disposable profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const script = path.resolve(__dirname, '../cli/paperloop-agent.ps1');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paperloop-agent-client-'));
const base = path.join(root, 'Zotero', 'Zotero');
const profile = path.join(base, 'Profiles', 'agent.test');
const token = crypto.randomBytes(32).toString('hex');
const jobID = crypto.randomBytes(16).toString('hex');
const requestID = crypto.randomUUID();
const url = 'https://kns.cnki.net/kcms2/article/abstract?v=fixture%20A&x=2';
const headers = { 'Content-Type': 'application/json; charset=utf-8' };
const pending = [];
const received = [];
const saved = { ok: true, jobID, state: 'saved', title: '文献测试', collectionKey:'COLL0001' };
const server = http.createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
        try {
            assert.equal(req.method, 'POST');
            assert.equal(req.url, '/paperloop/cli/v1');
            assert.equal(req.headers['zotero-allowed-request'], '1');
            assert.ok(req.headers['x-paperloop-cli-token'] === token, 'Must send local credential header');
            assert.match(req.headers['content-type'], /^application\/json/i);
            const payload = JSON.parse(body);
            received.push(payload);
            assert.ok(pending.length, 'Unexpected request or retry');
            const step = pending.shift();
            if (step.hang) return; // Expiry must not produce a second write.
            if (step.drop) { req.socket.destroy(); return; }
            res.writeHead(step.httpStatus || 200, step.headers || headers);
            res.end(typeof step.result === 'string' ? step.result : JSON.stringify(step.result));
        } catch (error) {
            server.failure = error;
            res.writeHead(500, headers);
            res.end('{}');
        }
    });
});
let checks = 0;
async function run(args, steps, exitCode = 0, automaticProfile = false) {
    pending.push(...steps);
    received.length = 0;
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', script, ...args, ...(automaticProfile ? [] : ['-ProfilePath', profile])],
        { windowsHide: true, env: { ...process.env, APPDATA: root }, timeout: 20000 });
    let stdout = '', stderr = '';
    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');
    proc.stdout.on('data', chunk => { stdout += chunk; });
    proc.stderr.on('data', chunk => { stderr += chunk; });
    const [code] = await once(proc, 'close');
    assert.ok(!stdout.includes(token) && !stderr.includes(token), 'Client leaked credential');
    assert.doesNotMatch(stdout + stderr, /<html|PRIVATE_ERROR_BODY/i);
    if (server.failure) throw server.failure;
    assert.equal(code, exitCode, JSON.stringify({ command: args[0], stdout, stderr }));
    assert.equal(stderr, '');
    assert.equal(pending.length, 0, 'Expected more HTTP requests');
    checks++;
    return JSON.parse(stdout);
}
async function main() {
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(path.join(base, 'profiles.ini'), '[Profile0]\nPath=Profiles/agent.test\nIsRelative=1\nDefault=1\n');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const config = {protocol:1, token, host:'127.0.0.1', port:server.address().port, path:'/paperloop/cli/v1'};
    const setDiscovery = data => fs.writeFileSync(path.join(profile, 'paperloop-cli.json'), JSON.stringify(data));
    setDiscovery(config);
    const status = {ok:true, enabled:true, connected:true, libraryID:1, collectionKey:'COLL0001', collectionName:'文献草稿',
        collections:[
            {libraryID:1,collectionKey:'COLL0001',collectionName:'文献草稿',targetID:'C1',isDefault:true},
            {libraryID:1,collectionKey:'ABCD1234',collectionName:'论文参考文献',targetID:'C2',isDefault:false}
        ]};
    assert.deepEqual(await run(['status'], [{result:status}], 0, true), status);
    assert.deepEqual(received, [{action:'agent-status'}]);
    const waiting = {ok:true, jobID, state:'queued', collectionKey:'COLL0001'};
    let reply = await run(['collect','-Url',url,'-Doi','10.1000/fixture','-RequestID',requestID,'-WaitSeconds','8'],
        [{result:waiting},{result:{...waiting,state:'running'}},{result:saved}]);
    assert.equal(reply.state,'saved');
    assert.equal(reply.title,saved.title);
    assert.equal(reply.requestID,requestID);
    assert.deepEqual(received, [{action:'collect',url,doi:'10.1000/fixture',requestID},
        {action:'collection-job',jobID},{action:'collection-job',jobID}]);
    reply = await run(['collect','-Url',url], [{result:waiting}]);
    assert.match(reply.requestID,/^[a-f0-9]{32}$/);
    assert.deepEqual(received,[{action:'collect',url,requestID:reply.requestID}]);
    assert.equal(reply.collectionKey,status.collectionKey);
    reply = await run(['collect','-Url',url,'-CollectionKey','aBcd1234','-WaitSeconds','5'],
        [{result:{...waiting,collectionKey:'ABCD1234'}},{result:{...saved,collectionKey:'ABCD1234'}}]);
    assert.equal(reply.collectionKey,status.collections[1].collectionKey);
    assert.equal(reply.state,'saved');
    assert.deepEqual(received,[{action:'collect',url,requestID:reply.requestID,collectionKey:'ABCD1234'},
        {action:'collection-job',jobID}]);
    const page = {...waiting,openPageOnly:true,collectionKey:'ABCD1234'};
    reply = await run(['save-page','-Url',url,'-Doi','10.1000/fixture','-CollectionKey','abcd1234',
        '-RequestID',requestID,'-WaitSeconds','6'], [{result:page},{result:{...page,state:'saved'}}]);
    assert.equal(reply.state,'saved');
    assert.deepEqual(received,[{action:'collect',url,doi:'10.1000/fixture',requestID,collectionKey:'ABCD1234',openPageOnly:true},
        {action:'collection-job',jobID}]);
    reply = await run(['save-page','-Url',url], [{result:{...page,state:'failed',reason:'PAGE_NOT_OPEN'}}],2);
    assert.equal(reply.reason,'PAGE_NOT_OPEN');
    assert.deepEqual(received,[{action:'collect',url,requestID:reply.requestID,openPageOnly:true}]);
    reply = await run(['save-page','-Url',url], [{result:{...page,state:'failed',reason:'BROWSER_UPDATE_REQUIRED'}}],2);
    assert.equal(reply.reason,'BROWSER_UPDATE_REQUIRED'); assert.equal(received.length,1);
    reply = await run(['save-page','-Url',url], [{httpStatus:400,result:{ok:false,error:'INVALID_FIELDS'}}],1);
    assert.equal(reply.error,'INVALID_FIELDS'); assert.match(reply.message,/Update both/);
    assert.equal(received.length,1,'Old Zotero version must never cause a fallback to collect');
    reply = await run(['save-page','-Url',url], [{result:waiting}],1);
    assert.equal(reply.error,'INVALID_RESPONSE','Reject missing open-page acknowledgement');
    reply = await run(['save-page','-Url',url], [{result:{...saved,openPageOnly:false}}]);
    assert.equal(reply.state,'saved','An existing completed job is safe to reuse');
    reply = await run(['save-page','-Url',url,'-WaitSeconds','5'],
        [{result:page},{result:{...saved,openPageOnly:true}}],1);
    assert.equal(reply.error,'INVALID_RESPONSE','Do not change destinations while waiting for a save-page job');
    reply = await run(['save-page','-Url',url,'-CollectionKey','COLL0001'], [{result:page}],1);
    assert.equal(reply.error,'INVALID_RESPONSE');
    reply = await run(['collect','-Url',url,'-CollectionKey','Z9999999'],
        [{httpStatus:403,result:{ok:false,error:'TARGET_NOT_AUTHORIZED',message:'该分类未授权'}}],1);
    assert.equal(reply.error,'TARGET_NOT_AUTHORIZED');
    assert.equal(reply.httpStatus,403);
    assert.equal(received.length,1,'Do not retry with the default destination after rejection');
    reply = await run(['collect','-Url',url,'-CollectionKey','ABCD1234','-WaitSeconds','5'],
        [{result:{...waiting,collectionKey:'ABCD1234'}},{result:saved}],1);
    assert.equal(reply.error,'INVALID_RESPONSE','Reject a job response if its collection changes');
    assert.equal(reply.jobID,jobID);
    reply = await run(['job','-JobID',jobID,'-WaitSeconds','1'], [{result:waiting},{result:waiting}]);
    assert.equal(reply.waitTimedOut,true);
    assert.equal(reply.state,'queued');
    assert.ok(received.every(item => item.action === 'collection-job'));
    assert.equal(reply.nextAction, 'check_job');
    assert.ok(Number.isSafeInteger(reply.elapsedMs) && reply.elapsedMs >= 900);
    const blocker = crypto.randomBytes(16).toString('hex');
    const blocked = {...waiting,blockedBy:blocker,blockedReason:'verification_required'};
    reply = await run(['job','-JobID',jobID,'-Quick'],[{result:{...waiting,state:'unrecognized',reason:'NO_TRANSLATOR',retried:true}}],2);
    assert.equal(reply.nextAction,'ask_user');
    assert.equal(received.length,1);
    const start = Date.now();
    reply = await run(['collect','-Url',url,'-WaitSeconds','90'], [{result:blocked}],2);
    assert.equal(reply.state,'queued');
    assert.equal(reply.blockedBy,blocker);
    assert.equal(reply.nextAction,'handle_blocker');
    assert.equal(reply.waitTimedOut,undefined);
    assert.equal(received.length,1);
    console.log('Queued behind verification, 90s poll limit: '+received.length+' call, '+reply.elapsedMs+' ms in client, '+(Date.now()-start)+' ms incl. PowerShell');
    reply = await run(['job','-JobID',jobID,'-Quick'], [{result:waiting},{result:{...blocked,blockedReason:'login_required'}}],2);
    assert.equal(reply.nextAction,'handle_blocker');
    assert.equal(reply.blockedReason,'login_required');
    assert.equal(reply.waitTimedOut,undefined);
    assert.deepEqual(received.map(x => x.action),['collection-job','collection-job']);
    for (const bad of [{blockedBy:jobID},{blockedReason:'running'},{state:'running'},{blockedBy:'invalid'}]) {
        assert.equal((await run(['job','-JobID',jobID,'-Quick'],[{result:{...blocked,...bad}}],1)).error,'INVALID_RESPONSE');
    }
    reply = await run(['save-page','-Url',url,'-Quick'],[{result:page},{result:{...page,state:'saved',hasPDF:true}}]);
    assert.equal(reply.nextAction,'done');
    assert.deepEqual(received.map(x => x.action),['collect','collection-job']);
    reply = await run(['job','-JobID',jobID,'-Quick'],[{result:{...waiting,state:'verification_required',hasSnapshot:true,itemKey:'ABCD1234',hasPDF:false}}],2);
    assert.equal(reply.nextAction,'verify_in_browser');
    assert.equal(reply.itemKey,'ABCD1234');
    assert.equal(received.length,1);
    assert.equal((await run(['job','-JobID',jobID],[{result:{...saved,hasPDF:'false'}}],1)).error,'INVALID_RESPONSE');
    assert.equal((await run(['job','-JobID',jobID],[{result:{...waiting,state:'uncertain'}}],2)).nextAction,'check_library');
    reply = await run(['collect','-Url',url,'-Quick','-RequestID',requestID],[{hang:true}],1);
    assert.equal(reply.error,'REQUEST_TIMEOUT');
    assert.equal(reply.requestID,requestID);
    assert.equal(received.length,1);
    assert.ok(reply.elapsedMs >= 7400 && reply.elapsedMs < 14000);
    reply = await run(['resume','-JobID',jobID,'-WaitSeconds','10'],
        [{result:{...waiting,state:'verification_required'}}], 2);
    assert.equal(reply.state, 'verification_required');
    assert.deepEqual(received,[{action:'collection-resume',jobID,requestID:reply.requestID}]);
    reply = await run(['cancel','-JobID',jobID], [{result:{...waiting,state:'cancelled'}}]);
    assert.deepEqual(received,[{action:'collection-cancel',jobID,requestID:reply.requestID}]);
    reply = await run(['job','-JobID',jobID], [{result:{...waiting,state:'metadata_only'}}]);
    assert.equal(reply.state,'metadata_only');
    assert.equal(reply.nextAction,'check_pdf');
    reply = await run(['collect','-Url',url], [{httpStatus:403,result:{ok:false,error:'FORBIDDEN',message:'授权已关闭'}}], 1);
    assert.equal(reply.httpStatus,403);
    assert.equal(reply.message,'授权已关闭');
    assert.equal(reply.error,'FORBIDDEN');
    reply = await run(['collect','-Url',url], [{drop:true}], 1);
    assert.equal(reply.error,'ZOTERO_UNREACHABLE');
    assert.equal(received.length,1);
    assert.equal(reply.requestID,received[0].requestID);
    reply = await run(['job','-JobID',jobID], [{result:{...saved,jobID:'f'.repeat(32)}}], 1);
    assert.equal(reply.error,'INVALID_RESPONSE');
    reply = await run(['status'], [{result:{...status,token}}], 1);
    assert.equal(reply.error,'INVALID_RESPONSE');
    reply = await run(['status'], [{httpStatus:500,result:'<html>PRIVATE_ERROR_BODY</html>'}], 1);
    assert.equal(reply.error,'INVALID_RESPONSE');
    reply = await run(['status'], [{httpStatus:302,headers:{location:'http://127.0.0.1:'+config.port+'/wrong'},result:''}], 1);
    assert.equal(reply.httpStatus,302);
    for (const args of [['status','-Quick'],['collect','-Url',url,'-Quick','-WaitSeconds','8'],['job','-JobID','invalid'], ['collect','-Url',url,'-LibraryId','99'],
        ['status','-CollectionKey','ABCD1234'], ['job','-JobID',jobID,'-CollectionKey','ABCD1234'],
        ['resume','-JobID',jobID,'-CollectionKey','ABCD1234'], ['cancel','-JobID',jobID,'-CollectionKey','ABCD1234'],
        ['collect','-Url',url,'-CollectionKey','ABCD123'], ['collect','-Url',url,'-CollectionKey','ABCD12345'],
        ['collect','-Url',url,'-CollectionKey','ABCD-123'], ['collect','-Url',url,'-CollectionKey',''],
        ['save-page'], ['save-page','-Url',url,'-JobID',jobID], ['save-page','-Url',url,'-CollectionKey','DELETED'],
        ['save-page','-Url','http://www.sciencedirect.com/science/article/pii/S0957417424010339'],
        ['collect','-Url',url,'-WaitSeconds','301'], ['collect','-Url','https://a:b@example.com/']]) {
        assert.equal((await run(args,[],1)).error,'INVALID_ARGUMENT');
    }
    setDiscovery({...config,host:'example.invalid'});
    assert.equal((await run(['status'],[],1)).error,'INVALID_CONNECTION');
    console.log('PaperLoop Agent Windows PowerShell client: '+checks+' fixture checks passed');
}
main().catch(error => {console.error(error);process.exitCode=1;}).finally(() => {
    server.close();
    // Only the private fixture directory created above is removed.
    if (path.dirname(root) === path.resolve(os.tmpdir()) && path.basename(root).startsWith('paperloop-agent-client-')) {
        fs.rmSync(root, {recursive:true, force:true});
    }
});
