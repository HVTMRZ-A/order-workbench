const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../源码/code-match.js'),W=require('../源码/model.js');
const P=require('../源码/production.js'),Priority=require('../源码/priority.js');
const order=(id,model='GY3624')=>W.newOrder({id,number:'虚构-'+id,contractNumber:'虚构合同',customer:'虚构客户',model});
const code='3.00.00.01.01.00001';

test('保留全部完整型号，按长度排序并去重，规格只用于兜底',()=>{
 const specs='24V100AH AC220V50HZ 220V50HZ 24VDC IP65 V1.20 AC220V DC24V 100MAH 80KW 10KVA 30KG 12PCS';
 assert.deepEqual(C.identifiers('gy3624 LF3000-A 3D99 GY3624 '+specs),['LF3000-A','GY3624','3D99']);
 assert.deepEqual(C.identifiers('IP65 24V100AH ip65'),['24V100AH','IP65']);
 assert.deepEqual(C.identifiers('AC3000-B V123X IP123'),['AC3000-B','V123X','IP123']);
});
test('长规格不挤掉真实型号，不能按相同电池参数或相近前后缀串单',()=>{
 const orders=[order('甲','GY3624 24V100AH'),order('乙','GY5000 24V100AH'),order('丙','LF3000-A AC220V50HZ ALT900-A')];
 const match=text=>C.recognize(code+' 整机 '+text,orders)[0];
 assert.deepEqual(match('GY3624 24V100AH').candidates,['甲']);
 assert.equal(match('LF3000-A').orderId,'丙');
 assert.equal(match('ALT900-A').orderId,'丙');
 for(const text of ['24V100AH','GY5001 24V100AH','LF3000-A1','XLF3000-A'])assert.equal(match(text).use,false);
 assert.equal(match('GY3624 GY5000').use,false);
});
test('分段料号先遇到电气参数时继续查找型号，下一条料号独立识别',()=>{
 const text='料号：'+code+'\n物料名称：整机 24V100AH\n规格型号：GY3624\n1.2.3.4 整机 GY5000';
 assert.deepEqual(C.recognize(text,[order('甲'),order('乙','GY5000')],'auto').map(r=>[r.line,r.orderId]),[[1,'甲'],[4,'乙']]);
});
test('单格粘贴错型号或匹配多个机型只转预览，纯料号及唯一正确型号可填入',()=>{
 const orders=[order('甲','GY3624 24V100AH'),order('乙','GY5000 24V100AH')];
 const ctx=vm.createContext({CodeMatch:C,P,errMsg:e=>{throw e;},batchMessage:assert.fail,
  saving:false,evidenceBusy:false,activeOrders:()=>orders,batchContract:'虚构合同',
  $$:()=>orders.map(o=>({dataset:{batchId:o.id}})),$:()=>({scrollIntoView(){}}),toast(){}});
 vm.runInContext(fs.readFileSync(require.resolve('../源码/code-clipboard.js'),'utf8'),ctx);
 vm.runInContext(fs.readFileSync(require.resolve('../源码/batch-codes-ui.js'),'utf8'),ctx);
 ctx.batchCodeChange=()=>{};
 function paste(text){
  let preview=false;
  ctx.analyzeBatchCodes=()=>{preview=true;};
  const input={dataset:{batchCodeId:'甲',batchCodeType:'machine'},value:'原值'};
  ctx.pasteBatchCodeDocument({target:{closest:()=>input},preventDefault(){},clipboardData:{getData:key=>key==='text/plain'?text:''}});
  return [input.value,preview];
 }
 assert.deepEqual(paste(code),[code,false]);
 assert.deepEqual(paste(code+' 整机 GY3624 24V100AH'),[code,false]);
 assert.deepEqual(paste('GY5000\t'+code+'\t整机'),['原值',true]);
 assert.deepEqual(paste(code+' 整机 GY3624 GY5000'),['原值',true]);
});
test('生产单独立包材列优先，产品中的包装要求合并并去重',()=>{
 const note=(packagingRequirements,productRequirements)=>{
  const sheet={sheet:'示例',fields:{headerQuantity:{value:'1'},notes:{value:''}},warnings:[],items:[{model:'GY3624',quantity:1,packagingRequirements,productRequirements}]};
  return P.toOrders({filename:'示例.xlsx'},sheet,{contractNumber:'虚构',customer:'虚构客户'})[0].materials.carton.note;
 };
 assert.equal(note(' 防潮袋 ','丝印单色'),'防潮袋');
 assert.equal(note('防潮袋','外箱加固'),'防潮袋\n外箱加固');
 assert.equal(note('外箱加固',' 外箱加固 '),'外箱加固');
 assert.equal(note('','独立包装'),'独立包装');
});
test('计划检查仅在有效的计划风险确认后解除机器缺号提示，结构检查仍可交接',()=>{
 const o=Object.assign(order('甲'),{appearance:true,machineConfirmed:true,procurementSent:true,planSent:true});
 for(const m of Object.values(o.materials))m.status='na';
 const ack={accountId:'虚构',at:'2026-12-01',missing:['machine']};
 o.riskAcceptances={purchase:ack};
 assert.deepEqual(W.planStructuralIssues(o),[]);
 assert.deepEqual(W.planIssues(o),['机器尚未填写料号']);
 o.riskAcceptances.plan=ack;
 assert.deepEqual(W.planIssues(o),[]);
 o.riskAcceptances.plan={...ack,missing:['carton']};
 assert.deepEqual(W.planIssues(o),['机器尚未填写料号']);
});
test('优先待办只统计未归档机型，多阶段确认只计一次且不能抵消缺号',()=>{
 const items=['甲','乙','丙','丁','戊','己'].map(id=>order(id));
 const ack={accountId:'虚构',at:'2026-12-01',missing:['machine']};
 items[0].riskAcceptances={machine:ack,purchase:ack};
 items[1].riskAcceptances={plan:ack};
 items[2].riskAcceptances={carton:ack};
 items[3].machineCode='已填';items[3].riskAcceptances={plan:ack};
 items[4].archived=true;items[4].riskAcceptances={machine:ack};
 items[5].machineCode='   ';items[5].riskAcceptances={purchase:ack};
 const [item]=Priority.pending(items);
 assert.deepEqual([item.missingCount,item.totalCount,item.riskAcceptedCount],[4,5,3]);
});

test('切回窗口只在截止、计数、风险或日期变化时重绘',()=>{
 const listeners={},items=[order('甲'),order('乙')];
 let renders=0,day='2026-12-01';
 const eventTarget={addEventListener(name,fn){listeners[name]=fn;}};
 const ctx=vm.createContext({Priority,W:{today:()=>day},window:eventTarget,document:eventTarget,
  activeOrders:()=>items,dataReady:true,view:'all',$:()=>({}),clearTimeout(){},setTimeout(){},render(){renders++;ctx.refreshPriority();}});
 vm.runInContext(fs.readFileSync(require.resolve('../源码/priority-ui.js'),'utf8'),ctx);
 ctx.refreshPriority();listeners.focus();listeners.visibilitychange();assert.equal(renders,0);
 items[0].createdAt=new Date(Date.now()-50*3600000).toISOString();
 listeners.focus();listeners.visibilitychange();assert.equal(renders,1);
 items[1].machineCode='已填';listeners.focus();assert.equal(renders,2);
 items[0].riskAcceptances={machine:{accountId:'虚构'}};listeners.focus();assert.equal(renders,3);
 day='2026-12-02';listeners.visibilitychange();listeners.focus();assert.equal(renders,4);
});

function saveContext(){
 const source=fs.readFileSync(require.resolve('../源码/app.js'),'utf8');
 const db={schema:1,revision:1,orders:[order('甲'),order('乙')],tracking:[]},calls=[],risks=[];
 db.orders[0].audit=[{id:'历史'}];db.orders[0].legacyHistory=[];
 const ctx=vm.createContext({db,saving:false,demo:false,syncSaveStatus(){},errMsg:e=>e.message,
  authorizeRisk:async orders=>{risks.push(...orders.map(o=>o.id));return [];},
  api:async(route,body)=>{
   calls.push({route,body});
   if(route==='tracking')return {revision:2,savedAt:'新时间',tracking:body.tracking,trackingAudit:['已记录']};
   if(route==='orders/patch')return {revision:2,savedAt:'新时间',orders:body.upsert.map(o=>({...o,audit:['服务端记录']}))};
   return {...body,revision:2};
  }});
 vm.runInContext(source.slice(source.indexOf('function writableOrder'),source.indexOf('function newFormSnapshot')),ctx);
 return {ctx,db,calls,risks};
}
test('追踪保存不提交订单或触发风险确认，局部更新追踪审计',async()=>{
 const {ctx,db,calls,risks}=saveContext(),previous=db.orders;
 await ctx.persist(structuredClone(db.orders),[{id:'追踪'}]);
 assert.equal(calls[0].route,'tracking');assert.ok(!('orders' in calls[0].body));
 assert.equal(db.orders,previous);assert.deepEqual(db.trackingAudit,['已记录']);assert.deepEqual(risks,[]);
});
test('批量修改和新增只发送变更项，剥离只读字段并回填服务端审计',async()=>{
 const {ctx,db,calls,risks}=saveContext(),previous=db.orders[1],orders=structuredClone(db.orders);
 orders[0].archived=true;orders.push(order('丙'));
 await ctx.persist(orders);
 const {route,body}=calls[0];assert.equal(route,'orders/patch');
 assert.deepEqual(risks,['甲','丙']);assert.equal(body.upsert.length,2);
 assert.ok(!('audit' in body.upsert[0])&&!('legacyHistory' in body.upsert[0]));
 assert.equal(db.orders[1],previous);assert.equal(db.orders[2].id,'丙');
 assert.deepEqual(db.orders[0].audit,['服务端记录']);assert.equal(db.revision,2);
});
test('删除、混合变更和备份导入保留全量保存',async()=>{
 for(const mode of ['删除','混合','备份']){
  const {ctx,db,calls}=saveContext(),orders=structuredClone(db.orders);
  if(mode==='删除')orders.pop();
  if(mode==='混合')orders[0].notes='更新';
  await ctx.persist(orders,mode==='混合'?[]:null,[],mode==='备份');
  assert.equal(calls[0].route,'data');
 }
});
test('增量冲突保留原数据并恢复保存状态',async()=>{
 const {ctx,db}=saveContext(),before=structuredClone(db);
 ctx.api=async()=>{throw Error('保存冲突');};
 await assert.rejects(ctx.persist([...db.orders,order('丙')]),/保存冲突/);
 assert.deepEqual(db,before);assert.equal(ctx.saveError,true);assert.equal(ctx.saving,false);assert.equal(ctx.lastSaveProblem,'保存冲突');
});

test('priority-ui 消除后从优先待办消失，并收纳到已消除待办目录支持检索与筛选',()=>{
 const els={};
 const getEl=sel=>els[sel]||(els[sel]={innerHTML:'',textContent:'',value:'',hidden:false});
 const listeners={};
 const eventTarget={addEventListener(name,fn){(listeners[name]||(listeners[name]=[])).push(fn);}};
 const fire=(name,event={})=>{for(const fn of listeners[name]||[])fn(event);};
 let renders=0;
 const items=[
  Object.assign(order('甲','GY3624'),{customer:'远航能源',contractNumber:'SO-A',alias:'A',createdAt:new Date(Date.now()-60*3600000).toISOString()}),
  Object.assign(order('乙','LF3000'),{customer:'青禾科技',contractNumber:'SO-B',alias:'B',machineCode:'M-B',createdAt:new Date(Date.now()-70*3600000).toISOString()})
 ];
 const ctx=vm.createContext({
  Priority,W,P,SaveState:{timestamp:v=>v||'未记录'},
  esc:v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  window:eventTarget,document:eventTarget,
  activeOrders:()=>items,dataReady:true,view:'priority',
  $:getEl,clearTimeout(){},setTimeout(){},
  render(){renders++;ctx.refreshPriority();}
 });
 vm.runInContext(fs.readFileSync(require.resolve('../源码/priority-ui.js'),'utf8'),ctx);
 ctx.refreshPriority();
 assert.match(getEl('#priority-list').innerHTML,/data-priority-dismiss="甲"/);
 assert.equal(getEl('#priority-panel').hidden,false);
 assert.equal(getEl('#priority-dismissed-panel').hidden,true);
 // 强制消除后，“优先待办”彻底消失，且不会在优先待办页面下方显示
 items[0].priorityDismissed=true;
 items[0].priorityDismissNote='暂缓核对';
 items[0].priorityDismissedAt='2026-12-23T01:00:00Z';
 items[0].priorityDismissedBy='测试用户（test）';
 items[1].priorityDismissed=true;
 items[1].priorityDismissNote='已补料号备查';
 items[1].priorityDismissedAt='2026-12-23T02:00:00Z';
 items[1].priorityDismissedBy='王五（wang）';
 fire('focus');
 assert.equal(renders,1);
 assert.equal(getEl('#nav-priority').textContent,0);
 assert.match(getEl('#priority-list').innerHTML,/暂无超时未建好机器料号的订单/);
 assert.equal(getEl('#priority-list').innerHTML.includes('暂缓核对'),false);
 assert.equal(getEl('#priority-dismissed-panel').hidden,true);
 // 切换到独立的“已消除待办”目录
 ctx.view='priority-dismissed';
 ctx.refreshPriority();
 assert.equal(getEl('#priority-panel').hidden,true);
 assert.equal(getEl('#priority-dismissed-panel').hidden,false);
 assert.equal(getEl('#priority-dismissed-count').textContent,'2 单');
 assert.match(getEl('#priority-dismissed-list').innerHTML,/暂缓核对/);
 assert.match(getEl('#priority-dismissed-list').innerHTML,/已补料号备查/);
 assert.match(getEl('#priority-dismissed-list').innerHTML,/data-priority-restore="甲"/);
 // 关键词检索
 getEl('#priority-dismissed-search').value='暂缓 远航';
 fire('input',{target:{id:'priority-dismissed-search'}});
 assert.equal(getEl('#priority-dismissed-count').textContent,'匹配 1 / 2 单');
 assert.match(getEl('#priority-dismissed-list').innerHTML,/暂缓核对/);
 assert.equal(getEl('#priority-dismissed-list').innerHTML.includes('已补料号备查'),false);
 // 无匹配结果提示
 getEl('#priority-dismissed-search').value='不存在的关键词';
 fire('input',{target:{id:'priority-dismissed-search'}});
 assert.equal(getEl('#priority-dismissed-count').textContent,'匹配 0 / 2 单');
 assert.match(getEl('#priority-dismissed-list').innerHTML,/没有匹配的已消除记录/);
 // 清除检索条件并按状态筛选
 fire('click',{target:{closest:sel=>sel==='[data-priority-dismissed-reset]'?{}:null}});
 getEl('#priority-dismissed-filter').value='filled';
 fire('change',{target:{id:'priority-dismissed-filter'}});
 assert.equal(getEl('#priority-dismissed-count').textContent,'匹配 1 / 2 单');
 assert.match(getEl('#priority-dismissed-list').innerHTML,/机器料号已补齐/);
 // 恢复提醒后回到优先待办
 items[0].priorityDismissed=false;
 items[0].priorityDismissNote='';
 items[0].priorityDismissedAt='';
 items[0].priorityDismissedBy='';
 getEl('#priority-dismissed-filter').value='';
 fire('focus');
 assert.equal(renders,2);
 assert.equal(getEl('#nav-priority').textContent,1);
 assert.equal(getEl('#priority-dismissed-count').textContent,'1 单');
});
