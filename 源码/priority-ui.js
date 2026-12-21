'use strict';
let priorityTimer = null, prioritySignature = '';
function priorityKey(items){
 return JSON.stringify([W.today(),items.map(({order,deadline,missingCount,totalCount,riskAcceptedCount})=>
  [order.id,deadline,missingCount,totalCount,riskAcceptedCount])]);
}
function checkPriority(){
 if(dataReady && priorityKey(Priority.overdue(activeOrders()))!==prioritySignature)render();
}

function refreshPriority() {
 const now = Date.now();
 const pending = Priority.pending(activeOrders());
 const overdue = pending.filter(item=>now>=item.deadline).sort((a,b)=>a.deadline-b.deadline);
 prioritySignature = priorityKey(overdue);
 $('#date-label').textContent=new Date(now).toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'});
 $('#nav-priority').textContent = overdue.length;
 $('#priority-panel').hidden = view !== 'priority';
 if (view === 'priority') {
  $('.orders-panel').hidden = true;
  $('.heading-import').hidden = true;
  $('#priority-count').textContent = overdue.length + ' 单';
  $('#priority-list').innerHTML = overdue.length ? `<table class="order-table priority-table">
   <thead><tr><th>订单 / 客户</th><th>加入工作台</th><th>料号确认截止</th><th>待办</th><th></th></tr></thead>
   <tbody>${overdue.map(({order, joinedAt, deadline, missingCount, totalCount, riskAcceptedCount}) => `<tr>
    <td><b class="order-no">${esc(P.alias(order))}</b><div class="order-customer">${esc(P.contract(order))}</div><div class="order-customer">${esc(order.customer)}</div></td>
    <td>${esc(SaveState.timestamp(new Date(joinedAt).toISOString()))}</td>
    <td class="amber-text">${esc(SaveState.timestamp(new Date(deadline).toISOString()))}</td>
    <td><span class="tag amber">缺机器料号 ${missingCount}/${totalCount} 个机型${riskAcceptedCount?'（含风险交接待补）':''}</span></td>
    <td><button class="secondary small" data-batch-order="${esc(order.id)}">整单确认</button></td>
   </tr>`).join('')}</tbody></table>` : '<div class="empty"><div class="empty-symbol">✓</div><h3>暂无超时未建好机器料号的订单</h3><p>从整单首次加入起满 48 小时，仍缺机器料号的订单会自动列在这里。</p></div>';
 }
 clearTimeout(priorityTimer);
 const deadlines = pending.map(item => item.deadline).filter(deadline => deadline > now);
 if (deadlines.length) {
  const delay = Math.min(Math.min(...deadlines) - now, 2147483647);
  priorityTimer = setTimeout(() => render(), delay);
 }
 return overdue;
}

window.addEventListener('focus', checkPriority);
document.addEventListener('visibilitychange', () => {
 if (!document.hidden) checkPriority();
});
