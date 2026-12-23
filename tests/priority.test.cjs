const {test}=require('node:test');
const assert=require('node:assert/strict');
const Priority=require('../源码/priority.js');
const now=Date.parse('2026-11-14T10:00:00+08:00');
function order(number, hours, machineCode='', extra={}){
 return {id:number,number,contractNumber:number,createdAt:new Date(now-hours*3600000).toISOString(),machineCode,...extra};
}
test('48小时前后按精确时间判定',()=>{
 const item=order('TEST',48);
 assert.equal(Priority.overdue([item],now-1).length,0);
 assert.equal(Priority.overdue([item],now).length,1);
});
test('同单多个缺料号机型只显示一个订单，部分补齐仍列入',()=>{
 const items=[order('TEST',50),order('TEST',50,'M',{id:'two'})];
 assert.equal(Priority.overdue(items,now).length,1);
 items[0].machineCode='M2';
 assert.equal(Priority.overdue(items,now).length,0);
});
test('整单从首次加入计时，补入机型不会推迟截止',()=>{
 const items=[order('TEST',60,'M1'),order('TEST',2,'',{id:'two'})];
 assert.equal(Priority.overdue(items,now).length,1);
 assert.equal(Priority.overdue(items,now)[0].deadline,now-12*3600000);
});
test('缺料号风险确认与手动加急不代替机器料号',()=>{
 const risk=order('TEST',60,' \n ',{planSent:true,priority:'normal',riskAcceptances:{machine:{accountId:'TEST'}}});
 assert.equal(Priority.overdue([risk],now).length,1);
 assert.equal(Priority.overdue([order('NEW',1,'',{priority:'urgent'})],now).length,0);
});
test('归档订单排除，缺失时间可回退到原导入时间',()=>{
 const items=[order('ARCHIVE',100,'',{archived:true}),order('IMPORTED',0,'',{createdAt:'',productionSource:{importedAt:new Date(now-50*3600000).toISOString()}})];
 assert.deepEqual(Priority.overdue(items,now).map(x=>x.order.number),['IMPORTED']);
});
test('按最早超时排序，计算不会改写数据',()=>{
 const items=[order('LATER',49),order('EARLIER',70)];
 const before=JSON.stringify(items);
 assert.deepEqual(Priority.overdue(items,now).map(x=>x.order.number),['EARLIER','LATER']);
 assert.equal(JSON.stringify(items),before);
});
test('强制消除整单后移出待办并进入已消除列表，且保留原流程状态',()=>{
 const at=new Date(now).toISOString();
 const items=[
  order('a',60,'',{contractNumber:'SO-1',alias:'1',history:[]}),
  order('b',50,'M-B',{contractNumber:'SO-1',alias:'1',history:[]}),
  order('c',55,'',{contractNumber:'SO-2',alias:'2',history:[]})
 ];
 const res=Priority.dismissGroup(items,'a',true,'  暂缓订单  ',at,'张三（zhangsan）');
 assert.equal(res.changedCount,2);
 assert.equal(res.total,2);
 assert.deepEqual(Priority.overdue(res.orders,now).map(x=>x.order.id),['c']);
 const dismissed=Priority.dismissed(res.orders);
 assert.equal(dismissed.length,1);
 assert.equal(dismissed[0].order.contractNumber,'SO-1');
 assert.equal(dismissed[0].dismissNote,'暂缓订单');
 assert.equal(dismissed[0].dismissedAt,at);
 assert.equal(dismissed[0].dismissedBy,'张三（zhangsan）');
 assert.equal(dismissed[0].missingCount,1);
 assert.equal(dismissed[0].totalCount,2);
 assert.equal(res.orders[0].machineCode,'');
 assert.equal(res.orders[1].machineCode,'M-B');
 assert.match(res.orders[0].history[0].text,/强制消除优先待办/);
 assert.match(res.orders[0].history[0].text,/暂缓订单/);
 // 重复相同原因无变化
 const again=Priority.dismissGroup(res.orders,'a',true,'暂缓订单',at,'李四（lisi）');
 assert.equal(again.changedCount,0);
 assert.equal(again.orders[0],res.orders[0]);
});
test('整单永久忽略：后续新增缺料号机型或清空已有料号仍不进入优先待办',()=>{
 const items=[order('a',60,'M-A',{contractNumber:'SO-1',alias:'1',history:[]})];
 const res=Priority.dismissGroup(items,'a',true,'长期忽略',new Date(now).toISOString(),'张三（zhangsan）');
 const mutated=[
  {...res.orders[0],machineCode:''},
  order('b',72,'',{contractNumber:'SO-1',alias:'1',history:[]})
 ];
 assert.equal(Priority.pending(mutated).length,0);
 assert.equal(Priority.overdue(mutated,now).length,0);
 assert.equal(Priority.dismissed(mutated).length,1);
 assert.equal(Priority.dismissed(mutated)[0].missingCount,2);
 assert.equal(Priority.dismissed(mutated)[0].totalCount,2);
});
test('补齐料号后在已消除列表显示已补齐，手动恢复后重新受监控',()=>{
 const items=[order('a',60,'',{contractNumber:'SO-1',alias:'1',history:[]})];
 const dismissedRes=Priority.dismissGroup(items,'a',true,'',new Date(now).toISOString(),'张三（zhangsan）');
 const filled=[{...dismissedRes.orders[0],machineCode:'M-NEW'}];
 assert.equal(Priority.dismissed(filled)[0].missingCount,0);
 const restoredFilled=Priority.dismissGroup(filled,'a',false,'',new Date(now+1000).toISOString(),'张三（zhangsan）');
 assert.equal(Priority.dismissed(restoredFilled.orders).length,0);
 assert.equal(Priority.overdue(restoredFilled.orders,now+1000).length,0);
 // 恢复后再清空料号，会重新进入优先待办
 const cleared=[{...restoredFilled.orders[0],machineCode:''}];
 assert.equal(Priority.overdue(cleared,now+1000).length,1);
 // 重复恢复无变化
 const restoredAgain=Priority.dismissGroup(restoredFilled.orders,'a',false);
 assert.equal(restoredAgain.changedCount,0);
});
test('归档订单和超长原因拦截',()=>{
 const archived=[order('arc',60,'',{contractNumber:'ARC',archived:true,history:[]})];
 assert.throws(()=>Priority.dismissGroup(archived,'arc',true),/归档订单/);
 const normal=[order('n1',60,'',{contractNumber:'SO-1',history:[]})];
 assert.throws(()=>Priority.dismissGroup(normal,'n1',true,'a'.repeat(501)),/500/);
 assert.throws(()=>Priority.dismissGroup(normal,'missing-id',true),/订单不存在/);
});
test('已消除待办支持多关键词检索和机器料号状态筛选',()=>{
 const at=new Date(now).toISOString();
 const base=[
  order('a1',60,'',{contractNumber:'SO-ALPHA-01',alias:'ALPHA',customer:'远航能源',model:'GY3624',history:[]}),
  order('a2',55,'M-2',{contractNumber:'SO-ALPHA-01',alias:'ALPHA',customer:'远航能源',model:'LF3000-A',history:[]}),
  order('b1',70,'M-B',{contractNumber:'SO-BETA-02',alias:'BETA',customer:'青禾科技',model:'GS9000',history:[]})
 ];
 const s1=Priority.dismissGroup(base,'a1',true,'备品暂缓',at,'张三（zhang）').orders;
 const s2=Priority.dismissGroup(s1,'b1',true,'已转线下处理',at,'李四（li）').orders;
 const dismissed=Priority.dismissed(s2);
 assert.equal(dismissed.length,2);
 assert.equal(Priority.filterDismissed(dismissed,'alpha').length,1);
 assert.equal(Priority.filterDismissed(dismissed,'lf3000-a 远航').length,1);
 assert.equal(Priority.filterDismissed(dismissed,'备品 张三').length,1);
 assert.equal(Priority.filterDismissed(dismissed,'gs9000 备品').length,0);
 assert.equal(Priority.filterDismissed(dismissed,'','missing').map(x=>x.order.contractNumber)[0],'SO-ALPHA-01');
 assert.equal(Priority.filterDismissed(dismissed,'','filled').map(x=>x.order.contractNumber)[0],'SO-BETA-02');
 assert.equal(Priority.filterDismissed(dismissed,'so-beta','missing').length,0);
 assert.equal(Priority.filterDismissed(dismissed,'so-beta','filled').length,1);
});
