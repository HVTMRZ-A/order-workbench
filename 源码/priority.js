(function (root) {
 'use strict';
 const P = typeof module === 'object' ? require('./production.js') : root.P;
 const LIMIT_MS = 48 * 60 * 60 * 1000;

 function groupTiming(group) {
  const missing = group.filter(order => !String(order.machineCode || '').trim());
  const riskAcceptedCount = missing.filter(order => ['machine', 'purchase', 'plan'].some(stage => {
   const ack = order.riskAcceptances?.[stage];
   return ack?.accountId && (ack.missing == null || (Array.isArray(ack.missing) && ack.missing.includes('machine')));
  })).length;
  const joinedTimes = group.map(order => {
   const created = Date.parse(order.createdAt);
   return Number.isFinite(created) ? created : Date.parse(order.productionSource?.importedAt);
  }).filter(Number.isFinite);
  const joinedAt = joinedTimes.length ? Math.min(...joinedTimes) : null;
  return {
   joinedAt,
   deadline: joinedAt === null ? null : joinedAt + LIMIT_MS,
   missingCount: missing.length,
   totalCount: group.length,
   riskAcceptedCount
  };
 }

 function isDismissedGroup(group) {
  return group.some(order => order.priorityDismissed === true);
 }

 function pending(orders) {
  return P.groups(orders.filter(order => !order.archived)).flatMap(group => {
   if (isDismissedGroup(group)) return [];
   const timing = groupTiming(group);
   if (!timing.missingCount || timing.joinedAt === null) return [];
   return [{ order: group[0], ...timing }];
  });
 }

 function overdue(orders, now = Date.now()) {
  return pending(orders).filter(item => now >= item.deadline)
   .sort((a, b) => a.deadline - b.deadline);
 }

 function dismissed(orders) {
  return P.groups(orders.filter(order => !order.archived)).flatMap(group => {
   if (!isDismissedGroup(group)) return [];
   const marked = group.filter(order => order.priorityDismissed === true);
   const sorted = marked.slice().sort((a, b) => String(b.priorityDismissedAt || '').localeCompare(String(a.priorityDismissedAt || '')));
   const primary = sorted[0] || marked[0];
   const dismissedAt = primary.priorityDismissedAt || marked.find(o => o.priorityDismissedAt)?.priorityDismissedAt || '';
   const dismissedBy = primary.priorityDismissedBy || marked.find(o => o.priorityDismissedBy)?.priorityDismissedBy || '';
   const dismissNote = primary.priorityDismissNote || marked.find(o => o.priorityDismissNote)?.priorityDismissNote || '';
   const models = [...new Set(group.map(o => o.model).filter(Boolean))];
   const searchText = [
    P.alias(group[0]),
    P.contract(group[0]),
    group[0].customer,
    group[0].customerCode,
    ...group.flatMap(o => [o.number, o.model, o.customerModel, o.machineCode, o.sales]),
    dismissedBy,
    dismissNote,
    dismissedAt
   ].filter(Boolean).join(' ').toLowerCase();
   return [{
    order: group[0],
    ...groupTiming(group),
    models,
    searchText,
    dismissedAt,
    dismissedBy,
    dismissNote
   }];
  }).sort((a, b) => String(b.dismissedAt || '').localeCompare(String(a.dismissedAt || '')) || ((b.joinedAt || 0) - (a.joinedAt || 0)));
 }

 function filterDismissed(items, query = '', status = '') {
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(item => {
   if (status === 'missing' && !item.missingCount) return false;
   if (status === 'filled' && item.missingCount > 0) return false;
   if (!tokens.length) return true;
   const haystack = item.searchText !== undefined
    ? String(item.searchText).toLowerCase()
    : [
     P.alias(item.order),
     P.contract(item.order),
     item.order?.customer,
     ...(item.models || [item.order?.model]),
     item.dismissedBy,
     item.dismissNote,
     item.dismissedAt
    ].filter(Boolean).join(' ').toLowerCase();
   return tokens.every(token => haystack.includes(token));
  });
 }

 function dismissGroup(orders, id, shouldDismiss, note = '', at = new Date().toISOString(), actor = '') {
  const anchor = orders.find(o => o.id === id);
  if (!anchor) throw Error('订单不存在，请刷新后重试');
  if (typeof shouldDismiss !== 'boolean') throw Error('优先待办消除状态无效');
  const cleanNote = shouldDismiss ? String(note ?? '').trim() : '';
  if (cleanNote.length > 500) throw Error('消除原因最多 500 字');
  const key = P.contract(anchor);
  const group = orders.filter(o => P.contract(o) === key);
  if (shouldDismiss && group.every(o => o.archived)) {
   throw Error('归档订单已移出优先待办，无需强制消除');
  }
  let changedCount = 0;
  const result = orders.map(o => {
   if (P.contract(o) !== key) return o;
   if (shouldDismiss) {
    if (o.priorityDismissed === true && (o.priorityDismissNote || '') === cleanNote) return o;
    changedCount++;
    return {
     ...o,
     priorityDismissed: true,
     priorityDismissNote: cleanNote,
     priorityDismissedAt: o.priorityDismissed === true && o.priorityDismissedAt ? o.priorityDismissedAt : at,
     priorityDismissedBy: o.priorityDismissed === true && o.priorityDismissedBy ? o.priorityDismissedBy : String(actor || ''),
     updatedAt: at,
     history: [
      ...(o.history || []),
      {
       at,
       text: `强制消除优先待办（${P.alias(o)}，共 ${group.length} 个机型，整单永久忽略直至手动恢复）${cleanNote ? '；原因：' + cleanNote : ''}`
      }
     ]
    };
   }
   if (!o.priorityDismissed && !o.priorityDismissNote && !o.priorityDismissedAt && !o.priorityDismissedBy) return o;
   changedCount++;
   return {
    ...o,
    priorityDismissed: false,
    priorityDismissNote: '',
    priorityDismissedAt: '',
    priorityDismissedBy: '',
    updatedAt: at,
    history: [
     ...(o.history || []),
     {
      at,
      text: `恢复优先待办提醒（${P.alias(o)}，共 ${group.length} 个机型）`
     }
    ]
   };
  });
  return { orders: result, changedCount, total: group.length, contract: key, alias: P.alias(anchor) };
 }

 const api = { LIMIT_MS, pending, overdue, dismissed, filterDismissed, dismissGroup };
 if (typeof module === 'object' && module.exports) module.exports = api;
 else root.Priority = api;
})(typeof globalThis === 'undefined' ? this : globalThis);
