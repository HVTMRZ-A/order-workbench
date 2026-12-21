/* 订单工作台 v1.0 · 领域规则，同时供界面与回归测试使用 */
(function(root){
'use strict';
const E=typeof module!=='undefined'?require('./evidence.js'):root.E;
const MATERIALS = [['silk','丝印'],['nameplate','铭牌'],['manual','说明书'],['carton','纸箱']];
const STATUS = {pending:'待确认',requested:'已向业务索取',received:'资料已收到',confirmed:'已确认',na:'不需要'};
const CARTON_TYPES = {kraft:'牛皮纸箱',color:'彩箱'};
const CARTON_GUIDANCE = '数量少优先考虑牛皮纸箱，数量多可考虑彩箱。请向业务核实后填写。';
function cartonCheckIssues(o){
 const issues=[];
 if(o.materials.carton.status==='na')return issues;
 if(!Object.hasOwn(CARTON_TYPES,o.cartonType)&&!(o.planSent&&o.cartonType===undefined))
  issues.push('纸箱箱型尚未与业务确认');
 if(o.cartonSizeConfirmed!==true&&!(o.planSent&&o.cartonSizeConfirmed===undefined))
  issues.push('纸箱尺寸尚未核对');
 return issues;
}
function cartonTypeLabel(o){
 if(o.materials.carton.status==='na')return '不需要';
 return Object.hasOwn(CARTON_TYPES,o.cartonType)?CARTON_TYPES[o.cartonType]:(o.planSent&&o.cartonType===undefined?'历史交接未记录':'待业务确认');
}
function cartonSizeLabel(o){
 if(o.materials.carton.status==='na')return '不需要';
 if(o.cartonSizeConfirmed===true)return '已核对';
 return o.planSent&&o.cartonSizeConfirmed===undefined?'历史交接未记录':'待核对';
}
const PLATE = {unknown:'待检查网版',existing:'已有网版，可直接用',requested:'已交二厂制版',ready:'二厂网版已完成',na:'无需制作网版'};
function uid(){return 'o_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,10);}
function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function newOrder(base={}){const at=new Date().toISOString();return Object.assign({id:uid(),number:'',customer:'',model:'',quantity:1,sales:'',due:'',priority:'normal',notes:'',appearance:false,machineConfirmed:false,machineReference:'',machineSource:'existing',machineCode:'',procurementSent:false,procurementDate:'',procurementNote:'',plate:'unknown',plateNote:'',planSent:false,planDate:'',planNote:'',cartonType:'',cartonSizeConfirmed:false,archived:false,createdAt:at,updatedAt:at,history:[],materials:Object.fromEntries(MATERIALS.map(([k])=>[k,{status:'pending',source:'existing',code:'',reference:'',note:''}]))},base);}
function riskState(o){if(!o)return {};const state={},missingMachine=!o.machineCode.trim();if(missingMachine&&o.machineConfirmed)state.machine=['machine'];if(missingMachine&&o.procurementSent)state.purchase=['machine'];for(const [key]of MATERIALS)if(o.materials[key].status==='confirmed'&&!o.materials[key].code.trim())state[key]=[key];if(o.planSent){const missing=[...(missingMachine?['machine']:[]),...MATERIALS.filter(([k])=>o.materials[k].status!=='na'&&!o.materials[k].code.trim()).map(([k])=>k)];if(missing.length)state.plan=missing;}return state;}
function riskAccepted(o,stage){const missing=riskState(o)[stage],ack=o.riskAcceptances?.[stage];return !!missing&&!!ack?.accountId&&!!ack?.at&&Array.isArray(ack.missing)&&[...ack.missing].sort().join(',')===[...missing].sort().join(',');}
function riskRequests(before,after){const old=riskState(before);return Object.entries(riskState(after)).filter(([stage,missing])=>!(before&&riskAccepted(before,stage)&&JSON.stringify([...(old[stage]||[])].sort())===JSON.stringify([...missing].sort()))&&(!old[stage]||[...old[stage]].sort().join(',')!==[...missing].sort().join(','))).map(([stage,missing])=>({stage,missing}));}
function procurementEligible(o){return o.appearance&&o.machineConfirmed;}
function planStructuralIssues(o){const a=[];if(!o.procurementSent)a.push('尚未完成采购交接');for(const[k,n]of MATERIALS)if(!isConfirmed(o.materials[k]))a.push(k==='carton'?'纸箱图案 / 版面尚未确认':n+'要求尚未确认');a.push(...cartonCheckIssues(o));if(!plateDone(o))a.push('丝印网版尚未就绪');return a;}
function machineCodeHandled(o){return !!o.machineCode.trim()||riskAccepted(o,'machine')||riskAccepted(o,'purchase');}
function isConfirmed(m){return ['confirmed','na'].includes(m.status);}
function hasCode(m,o,key){return m.status==='na'||!!m.code.trim()||!!o&&(riskAccepted(o,key)||riskAccepted(o,'plan'));}
function plateDone(o){return o.materials.silk.status==='na'||['existing','ready','na'].includes(o.plate);}
function procurementReady(o){return procurementEligible(o)&&(!!o.machineCode.trim()||riskAccepted(o,'purchase'));}
function planIssues(o){const a=[];if(!o.machineCode.trim()&&!riskAccepted(o,'plan'))a.push('机器尚未填写料号');if(!o.procurementSent)a.push('尚未将机器料号提供给采购');for(const [k,n] of MATERIALS){const m=o.materials[k];if(!isConfirmed(m))a.push(k==='carton'?'纸箱图案 / 版面尚未确认':n+'要求尚未确认');else if(!hasCode(m,o,k)&&!riskAccepted(o,'plan'))a.push(n+'尚未填写料号');}a.push(...cartonCheckIssues(o));if(!plateDone(o))a.push('丝印网版尚未就绪');return a;}
function checks(o){return [o.appearance&&o.machineConfirmed,machineCodeHandled(o),o.procurementSent,MATERIALS.every(([k])=>isConfirmed(o.materials[k]))&&!cartonCheckIssues(o).length,plateDone(o),MATERIALS.every(([k])=>isConfirmed(o.materials[k])&&hasCode(o.materials[k],o,k)),o.planSent];}
function complete(o){return checks(o).every(Boolean);}
function progress(o){return Math.round(checks(o).filter(Boolean).length/7*100);}
function waiting(o){return MATERIALS.some(([k])=>o.materials[k].status==='requested')||(o.materials.silk.status!=='na'&&o.plate==='requested');}
function overdue(o){return !!o.due&&o.due<today()&&!complete(o);}
function todos(o){const a=[];if(!o.appearance)a.push({text:'确认机器外形',who:'我'});if(!o.machineConfirmed)a.push({text:'确认机器状态，可后补丝印与包材',who:'我'});if(!o.machineCode.trim())a.push({text:'新建或查找机器料号',who:'我'});if(!o.procurementSent&&procurementReady(o))a.push({text:'提供机器料号给采购',who:'采购'});for(const [k,n] of MATERIALS){const m=o.materials[k];if(m.status==='pending')a.push({text:'确认'+n+'要求；资料不齐时向业务索取',who:'我'});if(m.status==='requested')a.push({text:'等待业务提供'+n+'资料',who:'业务'});if(m.status==='received')a.push({text:'核对业务提供的'+n+'资料',who:'我'});if(m.status==='confirmed'&&!m.code.trim())a.push({text:'新建或查找'+n+'料号',who:'我'});}if(o.materials.silk.status!=='na'){if(o.plate==='unknown')a.push({text:'检查现有网版；缺少时交二厂制作',who:'我'});if(o.plate==='requested')a.push({text:'等待二厂完成丝印网版',who:'二厂'});}for(const issue of cartonCheckIssues(o))a.push({text:issue,who:'我'});if(!o.planSent&&!planIssues(o).length)a.push({text:'将丝印及包材料号交计划下单',who:'计划'});return a;}
function stage(o){if(complete(o))return {key:'done',label:'流程已完成',tone:'green'};if(!o.appearance||!o.machineConfirmed)return {key:'machine',label:'确认机器状态',tone:'blue'};if(!machineCodeHandled(o))return {key:'purchase',label:'待建 / 查机器料号',tone:'blue'};if(!o.procurementSent)return {key:'purchase',label:'待交采购',tone:'blue'};if(MATERIALS.some(([k])=>!isConfirmed(o.materials[k])))return {key:'material',label:waiting(o)?'等待资料 / 确认':'确认丝印与包材',tone:waiting(o)?'amber':'blue'};if(cartonCheckIssues(o).length)return {key:'material',label:'核对纸箱箱型 / 尺寸',tone:'blue'};if(!plateDone(o))return {key:'material',label:o.plate==='requested'?'等待二厂制版':'待检查丝印网版',tone:'amber'};if(MATERIALS.some(([k])=>!hasCode(o.materials[k],o,k)))return {key:'plan',label:'待建 / 查包材料号',tone:'blue'};return {key:'plan',label:'待交计划下单',tone:'purple'};}
function tracks(o){return [o.appearance&&o.machineConfirmed?2:0,o.procurementSent?2:(o.machineCode.trim()?1:0),o.materials.silk.status==='na'||(isConfirmed(o.materials.silk)&&plateDone(o))?2:(o.plate==='requested'?1:0),MATERIALS.slice(1).every(([k])=>isConfirmed(o.materials[k])&&hasCode(o.materials[k],o,k))&&!cartonCheckIssues(o).length?2:(MATERIALS.slice(1).some(([k])=>o.materials[k].status==='requested')?1:0),o.planSent?2:0];}
function validate(o){const a=[];if(!o.number.trim())a.push('请填写订单号');if(!o.customer.trim())a.push('请填写客户名称');if(!o.model.trim())a.push('请填写机器型号');if(!Number.isInteger(Number(o.quantity))||Number(o.quantity)<=0)a.push('数量应为正整数');if(o.machineConfirmed&&!o.appearance)a.push('请先完成外形确认，再确认机器状态');if(o.procurementSent&&!procurementEligible(o))a.push('交采购前，请完成机器外形和状态确认');if(o.materials.silk.status!=='na'&&['existing','requested','ready'].includes(o.plate)&&o.materials.silk.status!=='confirmed')a.push('确认丝印要求后，再确认网版或提交二厂制版');if(o.cartonSizeConfirmed!==undefined&&typeof o.cartonSizeConfirmed!=='boolean')a.push('纸箱尺寸确认状态无效');if(o.cartonType!==undefined&&o.cartonType!==''&&!Object.hasOwn(CARTON_TYPES,o.cartonType))a.push('纸箱箱型无效');if(o.planSent)a.push(...planStructuralIssues(o));a.push(...E.errors(o.evidence));return a;}
function handoff(o,type){if(type==='purchase')return `【采购下单资料】\n订单：${o.alias||o.number}${o.contractNumber?'（'+o.contractNumber+'）':''}\n客户：${o.customer}\n机器型号：${o.model}\n数量：${o.quantity}\n机器料号：${o.machineCode||'待确认'}（${o.machineSource==='new'?'新建':'已有'}）\n机器状态：${o.appearance&&o.machineConfirmed?'已确认':'待确认'}\n资料 / 版本：${o.machineReference||'未填写'}\n丝印及包材：${MATERIALS.map(([k,n])=>n+' '+STATUS[o.materials[k].status]).join('；')}\n备注：${o.procurementNote||'无'}\n以上为复制文本，请核对后发送。`;
if(type==='sales')return `【订单资料待提供】\n订单：${o.alias||o.number}${o.contractNumber?'（'+o.contractNumber+'）':''}｜客户：${o.customer}\n机器：${o.model} × ${o.quantity}\n请提供：\n${MATERIALS.filter(([k])=>!isConfirmed(o.materials[k])).map(([k,n])=>`• ${n}资料 / 图稿 / 版本${o.materials[k].note?'（'+o.materials[k].note+'）':''}`).concat(cartonTypeLabel(o)==='待业务确认'?['• 请确认 '+o.quantity+' '+(o.unit||'台')+' 使用的纸箱箱型（牛皮纸箱或彩箱）']:[]).join('\n')||'当前没有待确认项目'}\n收到资料后我会核对并办理料号。`;
return `【计划下单资料】\n订单：${o.alias||o.number}${o.contractNumber?'（'+o.contractNumber+'）':''}\n客户：${o.customer}\n型号 / 数量：${o.model} / ${o.quantity}\n${MATERIALS.map(([k,n])=>`${k==='carton'?'纸箱图案 / 版面':n}：${o.materials[k].status==='na'?'不需要':o.materials[k].code||'料号待确认'}；${STATUS[o.materials[k].status]}${o.materials[k].reference?'；资料 '+o.materials[k].reference:''}`).join('\n')}\n纸箱箱型：${cartonTypeLabel(o)}\n纸箱尺寸：${cartonSizeLabel(o)}\n网版：${o.materials.silk.status==='na'?'不需要丝印':PLATE[o.plate]}\n备注：${o.planNote||'无'}\n${planIssues(o).length?'尚有待办：'+planIssues(o).join('；'):'已具备交计划条件，请核对后发送。'}`;}
function samples(){const a=newOrder({number:'示例 · SO-1023-01',customer:'远航能源',model:'GY3624',quantity:120,sales:'业务 · 陈',due:today(),appearance:true,machineConfirmed:true,machineCode:'DEMO-M-001',procurementSent:true,procurementDate:today(),notes:'示例数据，用于体验流程。所有客户与订单均为虚构。'});a.materials.silk.status='confirmed';a.materials.silk.code='DEMO-S-001';a.materials.silk.reference='客户 LOGO V2';a.plate='requested';a.materials.nameplate.status='requested';a.materials.manual.status='received';a.materials.carton.status='requested';
const b=newOrder({number:'示例 · SO-1023-02',customer:'青禾科技',model:'LF3000-A',quantity:80,sales:'业务 · 林',due:new Date(Date.now()+3*86400000).toLocaleDateString('sv'),priority:'urgent',appearance:true,notes:'先确认外形，丝印和包材后补。'});
const c=newOrder({number:'示例 · SO-1023-03',customer:'星野电气',model:'GS16000-51P',quantity:36,appearance:true,machineConfirmed:true,machineCode:'DEMO-M-003',procurementSent:true,procurementDate:today(),plate:'existing'});for(const [k] of MATERIALS){c.materials[k].status='confirmed';c.materials[k].code='DEMO-'+k.toUpperCase();}c.cartonType='kraft';c.cartonSizeConfirmed=true;const d=JSON.parse(JSON.stringify(c));d.id=uid();d.number='示例 · SO-1023-04';d.customer='云帆设备';d.planSent=true;d.planDate=today();return [a,b,c,d];}
const api={riskState,riskAccepted,riskRequests,procurementEligible,planStructuralIssues,machineCodeHandled,MATERIALS,STATUS,PLATE,CARTON_TYPES,CARTON_GUIDANCE,cartonCheckIssues,cartonTypeLabel,cartonSizeLabel,uid,today,newOrder,isConfirmed,hasCode,plateDone,procurementReady,planIssues,checks,complete,progress,waiting,overdue,todos,stage,tracks,validate,handoff,samples};if(typeof module!=='undefined')module.exports=api;root.W=api;
})(typeof window!=='undefined'?window:globalThis);
