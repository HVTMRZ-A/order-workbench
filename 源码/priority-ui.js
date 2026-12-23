'use strict';
let priorityTimer = null, prioritySignature = '', priorityDismissOrderId = '';
function priorityKey(items, dismissedItems = []) {
 return JSON.stringify([
  W.today(),
  items.map(({ order, deadline, missingCount, totalCount, riskAcceptedCount }) =>
   [order.id, deadline, missingCount, totalCount, riskAcceptedCount]),
  dismissedItems.map(({ order, dismissedAt, dismissedBy, dismissNote, missingCount, totalCount }) =>
   [order.id, dismissedAt, dismissedBy, dismissNote, missingCount, totalCount])
 ]);
}
function checkPriority() {
 const orders = activeOrders();
 if (dataReady && priorityKey(Priority.overdue(orders), Priority.dismissed(orders)) !== prioritySignature) render();
}
function priorityDismissedTableHTML(dismissedItems) {
 return `<table class="order-table priority-table priority-dismissed-table">
  <thead><tr><th>订单 / 客户</th><th>消除信息</th><th>当前机器料号</th><th></th></tr></thead>
  <tbody>${dismissedItems.map(({ order, models, dismissedAt, dismissedBy, dismissNote, missingCount, totalCount }) => `<tr>
   <td><b class="order-no">${esc(P.alias(order))}</b><div class="order-customer">${esc(P.contract(order))}</div><div class="order-customer">${esc(order.customer)}</div>${models?.length ? `<div class="priority-dismissed-models">${esc(models.slice(0, 3).join('、'))}${models.length > 3 ? ` 等 ${models.length} 个机型` : ''}</div>` : ''}</td>
   <td><div class="priority-dismiss-meta">${esc(dismissedAt ? SaveState.timestamp(dismissedAt) : '未记录时间')}${dismissedBy ? ' · ' + esc(dismissedBy) : ''}</div><div class="priority-dismiss-reason">${dismissNote ? esc(dismissNote) : '<span class="muted">未填写原因</span>'}</div></td>
   <td><span class="tag ${missingCount ? 'amber' : 'green'}">${missingCount ? `缺机器料号 ${missingCount}/${totalCount} 个机型` : '机器料号已补齐'}</span></td>
   <td><div class="priority-row-actions"><button class="secondary small" data-priority-restore="${esc(order.id)}">恢复提醒</button><button class="text-btn" data-audit-order="${esc(order.id)}">修改记录</button></div></td>
  </tr>`).join('')}</tbody></table>`;
}

function refreshPriority() {
 const now = Date.now();
 const orders = activeOrders();
 const pending = Priority.pending(orders);
 const overdue = pending.filter(item => now >= item.deadline).sort((a, b) => a.deadline - b.deadline);
 const dismissedItems = typeof Priority.dismissed === 'function' ? Priority.dismissed(orders) : [];
 prioritySignature = priorityKey(overdue, dismissedItems);
 $('#date-label').textContent = new Date(now).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
 $('#nav-priority').textContent = overdue.length;
 $('#priority-panel').hidden = view !== 'priority';
 const dismissedPanel = $('#priority-dismissed-panel');
 if (dismissedPanel) dismissedPanel.hidden = view !== 'priority-dismissed';
 if (view === 'priority' || view === 'priority-dismissed') {
  $('.orders-panel').hidden = true;
  $('.heading-import').hidden = true;
 }
 if (view === 'priority') {
  $('#priority-count').textContent = overdue.length + ' 单';
  $('#priority-list').innerHTML = overdue.length ? `<table class="order-table priority-table">
   <thead><tr><th>订单 / 客户</th><th>加入工作台</th><th>料号确认截止</th><th>待办</th><th></th></tr></thead>
   <tbody>${overdue.map(({ order, joinedAt, deadline, missingCount, totalCount, riskAcceptedCount }) => `<tr>
    <td><b class="order-no">${esc(P.alias(order))}</b><div class="order-customer">${esc(P.contract(order))}</div><div class="order-customer">${esc(order.customer)}</div></td>
    <td>${esc(SaveState.timestamp(new Date(joinedAt).toISOString()))}</td>
    <td class="amber-text">${esc(SaveState.timestamp(new Date(deadline).toISOString()))}</td>
    <td><span class="tag amber">缺机器料号 ${missingCount}/${totalCount} 个机型${riskAcceptedCount ? '（含风险交接待补）' : ''}</span></td>
    <td><div class="priority-row-actions"><button class="secondary small" data-batch-order="${esc(order.id)}">整单确认</button><button class="danger small" data-priority-dismiss="${esc(order.id)}">强制消除</button></div></td>
   </tr>`).join('')}</tbody></table>` : '<div class="empty"><div class="empty-symbol">✓</div><h3>暂无超时未建好机器料号的订单</h3><p>从整单首次加入起满 48 小时，仍缺机器料号的订单会自动列在这里。</p></div>';
 }
 if (view === 'priority-dismissed' && dismissedPanel) {
  const query = $('#priority-dismissed-search')?.value || '';
  const status = $('#priority-dismissed-filter')?.value || '';
  const filtering = !!(query.trim() || status);
  const filtered = typeof Priority.filterDismissed === 'function'
   ? Priority.filterDismissed(dismissedItems, query, status)
   : dismissedItems;
  $('#priority-dismissed-count').textContent = filtering
   ? `匹配 ${filtered.length} / ${dismissedItems.length} 单`
   : `${dismissedItems.length} 单`;
  $('#priority-dismissed-list').innerHTML = filtered.length
   ? priorityDismissedTableHTML(filtered)
   : dismissedItems.length
    ? '<div class="empty"><div class="empty-symbol">⌕</div><h3>没有匹配的已消除记录</h3><p>试试调整关键词或切换机器料号状态筛选。</p><div class="empty-actions"><button type="button" class="secondary" data-priority-dismissed-reset>清除检索条件</button></div></div>'
    : '<div class="empty"><div class="empty-symbol">⊘</div><h3>暂无已消除的优先待办</h3><p>在“优先待办”点击“强制消除”后的订单会收纳在这里，方便随时检索与恢复提醒。</p></div>';
 }
 clearTimeout(priorityTimer);
 const deadlines = pending.map(item => item.deadline).filter(deadline => deadline > now);
 if (deadlines.length) {
  const delay = Math.min(Math.min(...deadlines) - now, 2147483647);
  priorityTimer = setTimeout(() => render(), delay);
 }
 return overdue;
}

function priorityActorLabel() {
 if (!accountSession) return demo ? '示例体验' : '';
 const name = String(accountSession.name || accountSession.username || '').trim();
 const username = String(accountSession.username || '').trim();
 return username ? `${name}（${username}）` : name;
}

function openPriorityDismiss(id) {
 if (!dataReady || saving || evidenceBusy) { toast('正在读取或保存，请稍后再操作', true); return; }
 if (hasPendingChanges()) { toast('请先保存或关闭当前编辑，再强制消除优先待办', true); return; }
 const anchor = activeOrders().find(o => o.id === id);
 if (!anchor || anchor.archived) { toast('请在未归档订单中操作', true); return; }
 const group = activeOrders().filter(o => P.contract(o) === P.contract(anchor) && !o.archived);
 const missingCount = group.filter(o => !String(o.machineCode || '').trim()).length;
 priorityDismissOrderId = anchor.id;
 $('#priority-dismiss-summary').textContent = `${P.alias(anchor)} · ${P.contract(anchor)} · ${anchor.customer} · 共 ${group.length} 个未归档机型（当前缺机器料号 ${missingCount} 个）`;
 $('#priority-dismiss-note').value = '';
 $('#priority-dismiss-ack').checked = false;
 $('#priority-dismiss-confirm').disabled = true;
 $('#priority-dismiss-error').textContent = '';
 $('#priority-dismiss-account').textContent = priorityActorLabel() || '当前登录账户';
 $('#priority-dismiss-dialog').showModal();
 $('#priority-dismiss-note').focus();
}

function closePriorityDismiss() {
 if (saving) return;
 priorityDismissOrderId = '';
 const dialog = $('#priority-dismiss-dialog');
 if (dialog?.open) dialog.close();
}

async function submitPriorityDismiss(e) {
 e.preventDefault();
 if (saving || !priorityDismissOrderId) return;
 if (!$('#priority-dismiss-ack').checked) {
  $('#priority-dismiss-error').textContent = '请先勾选知悉确认框。';
  return;
 }
 const note = $('#priority-dismiss-note').value.trim();
 if (note.length > 500) {
  $('#priority-dismiss-error').textContent = '消除原因最多 500 字。';
  return;
 }
 const confirmBtn = $('#priority-dismiss-confirm');
 confirmBtn.disabled = true;
 $('#priority-dismiss-error').textContent = '';
 try {
  const preview = Priority.dismissGroup(activeOrders(), priorityDismissOrderId, true, note, new Date().toISOString(), priorityActorLabel());
  if (!preview.changedCount) {
   closePriorityDismiss();
   render();
   return;
  }
  await persist(preview.orders);
  priorityDismissOrderId = '';
  $('#priority-dismiss-dialog').close();
  render();
  toast(`${demo ? '示例已更新' : '已保存'}：${preview.alias} 已从优先待办消除，记录已收纳至“已消除待办”目录`);
 } catch (err) {
  $('#priority-dismiss-error').textContent = errMsg(err);
  confirmBtn.disabled = !$('#priority-dismiss-ack').checked;
 }
}

async function restorePriorityGroup(id) {
 if (!dataReady || saving || evidenceBusy) { toast('正在读取或保存，请稍后再操作', true); return; }
 if (hasPendingChanges()) { toast('请先保存或关闭当前编辑，再恢复优先待办提醒', true); return; }
 const anchor = activeOrders().find(o => o.id === id);
 if (!anchor) return;
 const contract = P.contract(anchor);
 const group = activeOrders().filter(o => P.contract(o) === contract);
 if (!confirm(`恢复 ${P.alias(anchor)}（${contract}）的优先待办提醒？\n包含同合同全部 ${group.length} 个机型；若机器料号仍为空且已满 48 小时，将重新出现在优先待办中。`)) return;
 try {
  const preview = Priority.dismissGroup(activeOrders(), id, false, '', new Date().toISOString(), priorityActorLabel());
  if (!preview.changedCount) return;
  await persist(preview.orders);
  render();
  toast(`${demo ? '示例已更新' : '已保存'}：${preview.alias} 已恢复优先待办提醒`);
 } catch (err) {
  toast('恢复提醒未保存：' + errMsg(err), true);
 }
}

document.addEventListener('click', e => {
 const dismissBtn = e.target.closest?.('[data-priority-dismiss]');
 if (dismissBtn) { openPriorityDismiss(dismissBtn.dataset.priorityDismiss); return; }
 const restoreBtn = e.target.closest?.('[data-priority-restore]');
 if (restoreBtn) { void restorePriorityGroup(restoreBtn.dataset.priorityRestore); return; }
 if (e.target.closest?.('[data-priority-dismissed-reset]')) {
  if ($('#priority-dismissed-search')) $('#priority-dismissed-search').value = '';
  if ($('#priority-dismissed-filter')) $('#priority-dismissed-filter').value = '';
  refreshPriority();
  return;
 }
 if (e.target.closest?.('#priority-dismiss-close,#priority-dismiss-cancel')) closePriorityDismiss();
});
document.addEventListener('input', e => {
 if (e.target?.id === 'priority-dismissed-search') refreshPriority();
});
document.addEventListener('change', e => {
 if (e.target?.id === 'priority-dismissed-filter') { refreshPriority(); return; }
 if (e.target?.id === 'priority-dismiss-ack') {
  const confirmBtn = $('#priority-dismiss-confirm');
  if (confirmBtn) confirmBtn.disabled = !e.target.checked || saving;
 }
});
document.addEventListener('submit', e => {
 if (e.target?.id === 'priority-dismiss-form') void submitPriorityDismiss(e);
});
document.addEventListener('cancel', e => {
 if (e.target?.id === 'priority-dismiss-dialog') {
  e.preventDefault();
  closePriorityDismiss();
 }
}, true);

window.addEventListener('focus', checkPriority);
document.addEventListener('visibilitychange', () => {
 if (!document.hidden) checkPriority();
});
