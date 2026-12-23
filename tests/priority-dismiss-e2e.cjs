const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const W = require('../源码/model.js');
const P = require('../源码/production.js');
const Priority = require('../源码/priority.js');

const root = path.resolve(__dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ow-priority-dismiss-'));
const now = Date.now();
const wait = ms => new Promise(r => setTimeout(r, ms));
let proc = null, instance = null, cookie = '';

function seedOrders() {
 return [
  P.normalize(W.newOrder({
   id: 'a1', number: 'SO-DISMISS-01', contractNumber: 'SO-DISMISS', alias: 'DISMISS',
   customer: '虚构客户甲', model: 'DEMO-1', quantity: 2,
   createdAt: new Date(now - 60 * 3600000).toISOString(), machineCode: ''
  })),
  P.normalize(W.newOrder({
   id: 'a2', number: 'SO-DISMISS-02', contractNumber: 'SO-DISMISS', alias: 'DISMISS',
   customer: '虚构客户甲', model: 'DEMO-2', quantity: 1,
   createdAt: new Date(now - 52 * 3600000).toISOString(), machineCode: 'M-2'
  })),
  P.normalize(W.newOrder({
   id: 'b1', number: 'SO-KEEP-01', contractNumber: 'SO-KEEP', alias: 'KEEP',
   customer: '虚构客户乙', model: 'DEMO-3', quantity: 1,
   createdAt: new Date(now - 50 * 3600000).toISOString(), machineCode: ''
  }))
 ];
}

async function launch() {
 proc = spawn(path.join(root, '订单工作台.exe'), ['--no-browser', '--data-dir', dataDir], {
  windowsHide: true, stdio: 'ignore'
 });
 for (let i = 0; i < 100; i++) {
  try {
   const current = JSON.parse(fs.readFileSync(path.join(dataDir, 'instance.json'), 'utf8'));
   if (current.pid === proc.pid) { instance = current; return; }
  } catch {}
  await wait(100);
 }
 throw Error('启动订单工作台失败');
}

async function request(route, body) {
 const token = new URL(instance.url).pathname.split('/')[1];
 const headers = { 'X-Workbench-Token': token };
 if (cookie) headers.Cookie = cookie;
 if (body !== undefined) headers['Content-Type'] = 'application/json';
 const res = await fetch(instance.url + 'api/' + route, {
  method: body === undefined ? 'GET' : 'POST',
  headers,
  body: body === undefined ? undefined : JSON.stringify(body)
 });
 const setCookie = res.headers.get('set-cookie');
 if (setCookie) cookie = setCookie.split(';')[0];
 const json = await res.json();
 return { status: res.status, data: json };
}

async function stop() {
 if (!proc) return;
 const old = proc;
 try { await request('quit', {}); } catch {}
 await Promise.race([new Promise(r => old.once('exit', r)), wait(2500)]);
 if (old.exitCode === null) old.kill();
 proc = null;
}

function writable({ audit, legacyHistory, ...order }) { return order; }

(async () => {
 fs.writeFileSync(path.join(dataDir, 'orders.json'), JSON.stringify({ schema: 1, revision: 0, orders: seedOrders() }));
 await launch();

 // 1. 创建账户并登录
 let res = await request('auth/create', { username: 'tester', name: '测试员', password: 'TestPassword123' });
 assert.equal(res.status, 200, JSON.stringify(res.data));
 res = await request('auth/login', { username: 'tester', password: 'TestPassword123' });
 assert.equal(res.status, 200, JSON.stringify(res.data));

 // 2. 初始数据校验：2 个超时未消除合同
 res = await request('data');
 assert.equal(res.status, 200);
 let db = res.data;
 assert.equal(Priority.overdue(db.orders, now).length, 2);

 // 3. 超长消除原因应被后端拒绝（400）
 const tooLong = writable(db.orders[0]);
 tooLong.priorityDismissed = true;
 tooLong.priorityDismissNote = '超'.repeat(501);
 res = await request('orders/patch', { revision: db.revision, upsert: [tooLong] });
 assert.equal(res.status, 400, JSON.stringify(res.data));
 assert.match(res.data.error, /500/);

 // 4. 通过增量接口强制消除整单（含原因），尝试伪造操作人与时间
 const dismissed = Priority.dismissGroup(db.orders, 'a1', true, '暂缓交付，线下已确认', '1999-01-01T00:00:00Z', '伪造账户（fake）');
 assert.equal(dismissed.changedCount, 2);
 const upsert = dismissed.orders.filter(o => o.contractNumber === 'SO-DISMISS').map(writable);
 upsert[0].priorityDismissedBy = '伪造账户（fake）';
 upsert[0].priorityDismissedAt = '1999-01-01T00:00:00Z';
 res = await request('orders/patch', { revision: db.revision, upsert });
 assert.equal(res.status, 200, JSON.stringify(res.data));
 assert.equal(res.data.orders.length, 2);
 const tx = res.data.orders[0].audit.at(-1).transaction;
 assert.ok(tx);
 assert.equal(res.data.orders[1].audit.at(-1).transaction, tx);
 for (const o of res.data.orders) {
  assert.equal(o.priorityDismissed, true);
  assert.equal(o.priorityDismissNote, '暂缓交付，线下已确认');
  assert.equal(o.priorityDismissedBy, '测试员（tester）');
  assert.notEqual(o.priorityDismissedAt, '1999-01-01T00:00:00Z');
  assert.ok(o.audit.at(-1).changes.some(c => c.field === 'priorityDismissed' && c.before === false && c.after === true));
  assert.ok(o.audit.at(-1).changes.some(c => c.field === 'priorityDismissNote' && c.after === '暂缓交付，线下已确认'));
 }
 assert.equal(res.data.orders.find(o => o.id === 'a1').machineCode, '');
 assert.equal(res.data.orders.find(o => o.id === 'a1').machineConfirmed, false);

 // 5. 重启后状态、原因、操作人、时间和审计保留，且未产生脏字段
 await stop();
 await launch();
 res = await request('auth/login', { username: 'tester', password: 'TestPassword123' });
 assert.equal(res.status, 200);
 res = await request('data');
 assert.equal(res.status, 200);
 db = res.data;
 assert.deepEqual(Priority.overdue(db.orders, now).map(x => x.order.contractNumber), ['SO-KEEP']);
 assert.deepEqual(Priority.dismissed(db.orders).map(x => x.order.contractNumber), ['SO-DISMISS']);

 // 6. 不填原因消除 SO-KEEP，不应产生空原因脏变更
 const keepDismiss = Priority.dismissGroup(db.orders, 'b1', true, '', new Date(now).toISOString(), 'tester');
 res = await request('orders/patch', { revision: db.revision, upsert: [writable(keepDismiss.orders.find(o => o.id === 'b1'))] });
 assert.equal(res.status, 200, JSON.stringify(res.data));
 const keepAfter = res.data.orders[0];
 assert.equal(keepAfter.priorityDismissed, true);
 assert.equal(keepAfter.priorityDismissNote, '');
 assert.equal(keepAfter.priorityDismissedBy, '测试员（tester）');
 assert.ok(!keepAfter.audit.at(-1).changes.some(c => c.field === 'priorityDismissNote'));

 // 7. 恢复 SO-DISMISS 提醒并确认字段清空和审计记录
 res = await request('data');
 db = res.data;
 const restored = Priority.dismissGroup(db.orders, 'a1', false);
 const restoreUpsert = restored.orders.filter(o => o.contractNumber === 'SO-DISMISS').map(writable);
 res = await request('orders/patch', { revision: db.revision, upsert: restoreUpsert });
 assert.equal(res.status, 200, JSON.stringify(res.data));
 for (const o of res.data.orders) {
  assert.equal(o.priorityDismissed, false);
  assert.equal(o.priorityDismissNote, '');
  assert.equal(o.priorityDismissedAt, '');
  assert.equal(o.priorityDismissedBy, '');
  assert.ok(o.audit.at(-1).changes.some(c => c.field === 'priorityDismissed' && c.before === true && c.after === false));
 }

 // 8. 再次获取全量数据并校验全量保存 + 备份导入向后兼容（带历史消除元信息）
 res = await request('data');
 db = res.data;
 assert.deepEqual(Priority.overdue(db.orders, now).map(x => x.order.contractNumber), ['SO-DISMISS']);
 const imported = P.normalize(W.newOrder({
  id: 'imp1', number: 'SO-IMP-01', contractNumber: 'SO-IMP', alias: 'IMP',
  customer: '虚构导入客户', model: 'IMP-1', quantity: 1,
  createdAt: new Date(now - 90 * 3600000).toISOString(),
  priorityDismissed: true,
  priorityDismissNote: '旧备份已消除',
  priorityDismissedAt: '2026-12-01T08:00:00Z',
  priorityDismissedBy: '历史账户（legacy）'
 }));
 res = await request('data', { schema: 1, revision: db.revision, backupImport: true, orders: [...db.orders, imported] });
 assert.equal(res.status, 200, JSON.stringify(res.data));
 const impSaved = res.data.orders.find(o => o.id === 'imp1');
 assert.equal(impSaved.priorityDismissed, true);
 assert.equal(impSaved.priorityDismissNote, '旧备份已消除');
 assert.equal(impSaved.priorityDismissedAt, '2026-12-01T08:00:00Z');
 assert.equal(impSaved.priorityDismissedBy, '历史账户（legacy）');

 // 9. 未消除订单编辑时不会产生多余的 priorityDismissed 审计
 const keepEdit = writable(res.data.orders.find(o => o.id === 'a1'));
 keepEdit.notes = '普通备注更新';
 res = await request('orders/patch', { revision: res.data.revision, upsert: [keepEdit] });
 assert.equal(res.status, 200, JSON.stringify(res.data));
 assert.ok(!res.data.orders[0].audit.at(-1).changes.some(c => c.field === 'priorityDismissed' || c.field === 'priorityDismissNote'));

 console.log('PASS: priority-dismiss-e2e (all 9 assertions passed)');
})().catch(e => {
 console.error(e);
 process.exitCode = 1;
}).finally(async () => {
 await stop();
 fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 3 });
});
