const {test,before,after}=require('node:test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const compiler=['Framework64','Framework'].map(dir=>path.join(process.env.WINDIR||'','Microsoft.NET',dir,'v4.0.30319','csc.exe')).find(file=>fs.existsSync(file));
let folder,exe;
before(()=>{
 if(!compiler)return;
 folder=fs.mkdtempSync(path.join(os.tmpdir(),'workbench-unit-'));
 exe=path.join(folder,'checks.exe');
 const sources=['Accounts.cs','MaterialDocument.cs','ProductionPreview.cs'].map(file=>path.resolve(__dirname,'../源码',file));
 execFileSync(compiler,['/nologo','/codepage:65001','/out:'+exe,'/reference:System.Web.Extensions.dll','/reference:System.Xml.Linq.dll','/reference:System.IO.Compression.dll',...sources,path.join(__dirname,'HighPriorityTests.cs')],{cwd:folder,windowsHide:true});
});
after(()=>{if(folder)fs.rmSync(folder,{recursive:true,force:true,maxRetries:3});});
for(const [key,name] of Object.entries({
 documents:'文档按有效记录限额，保留分段、引号换行及来源，拒绝无料号和未闭合引号',
 production:'生产单排除注音与明细干扰，按区域读取经办人、日期和备注',
 account:'账户仅列公开信息，改名同步会话，改密保留当前会话并注销其他会话'
})){
 test(name,{skip:compiler?false:'需要 Windows 的 .NET Framework 编译器'},()=>{
  execFileSync(exe,[key],{cwd:folder,windowsHide:true});
 });
}
