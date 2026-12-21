using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Map=System.Collections.Generic.Dictionary<string,object>;

// 所有文件均为内存生成的虚构样例，账户目录由测试入口单独创建。
internal static class HighPriorityTests {
    static void Check(bool ok,string message){if(!ok)throw new Exception(message);}
    static void Reject(Action action,string expected){
        try{action();}catch(InvalidDataException ex){Check(ex.Message.Contains(expected),ex.Message);return;}
        throw new Exception("应拒绝："+expected);
    }
    static string Encode(string text){return Convert.ToBase64String(Encoding.UTF8.GetBytes(text));}
    static string Zip(params string[] files){
        using(var memory=new MemoryStream()){
            using(var archive=new ZipArchive(memory,ZipArchiveMode.Create,true)){
                for(int i=0;i<files.Length;i+=2)using(var writer=new StreamWriter(archive.CreateEntry(files[i]).Open()))writer.Write(files[i+1]);
            }
            return Convert.ToBase64String(memory.ToArray());
        }
    }
    static Map First(object value,string key){
        var json=new JavaScriptSerializer();
        var result=(Map)json.DeserializeObject(json.Serialize(value));
        return (Map)((object[])result[key])[0];
    }
    static Map Section(string text,string ext){return First(MaterialDocument.Read(Encode(text),"虚构."+ext),"sections");}
    static void Documents(){
        string noise=String.Concat(Enumerable.Repeat("说明 2026.10.26\n",250));
        string item="料号：1.2.3.4\n物料名称：整机 24V100AH\n规格型号：GY3624\n";
        var doc=Section(noise+String.Concat(Enumerable.Repeat(item,100)),"txt");
        var lines=((string)doc["text"]).Split('\n');var sources=(object[])doc["sources"];
        Check(lines.Length==100&&sources.Length==100&&lines.All(x=>x.Contains("GY3624"))&&(string)sources[99]=="第548行","分段记录或来源错误");
        Check(!((string)Section("1.2.3.4\n"+String.Concat(Enumerable.Repeat("说明\n",12))+"GY999","txt")["text"]).Contains("GY999"),"超出上下文范围");
        Check(((object[])Section(String.Concat(Enumerable.Repeat(item,200)),"txt")["sources"]).Length==200,"应允许200条");
        Reject(()=>Section(String.Concat(Enumerable.Repeat(item,201)),"txt"),"超过200条料号，请筛选或拆分后读取");
        Reject(()=>Section(noise,"txt"),"未找到包含点分数字料号的可见文字；图片或扫描内容请先转为文字。");
        foreach(string ext in new[]{"csv","tsv"}){
            string sep=ext=="csv"?",":"\t";
            var data=Section(noise+"1.2.3.4"+sep+"\"整机,含\"\"说明\"\"\r\nGY3624\"\n1.2.3.5"+sep+"GY5000",ext);
            Check(((string)data["text"]).Split('\n').Length==2&&(string)((object[])data["sources"])[1]=="第253行","引号内换行导致行号错位");
            Reject(()=>Section("1.2.3.4"+sep+"\"未闭合\nGY3624",ext),"引号未闭合");
        }
        var xml="<document><body>"+String.Concat(Enumerable.Repeat("<p><t>普通文字</t></p>",210))+
            "<p><t>料号：1.2.3.4</t></p><p><t>物料名称：整机</t></p><p><t>规格型号：GY3624</t></p>"+
            "<tbl><tr><tc><p><t>表头</t></p></tc></tr><tr><tc><p><t>1.2.3.5</t></p></tc><tc><p><t>GY5000</t></p></tc></tr></tbl></body></document>";
        var word=First(MaterialDocument.Read(Zip("word/document.xml",xml),"虚构.docx"),"sections");
        Check(((object[])word["sources"]).SequenceEqual(new[]{"Word段落211","Word表格1第2行"})&&((string)word["text"]).Contains("GY3624"),"段落或表格来源错误");
    }
    static string Row(int n,params string[] values){
        string row="<row>";
        for(int i=0;i<values.Length;i++)row+="<c r='"+(char)('A'+i)+n+"'"+(values[i]=="共享"?" t='s'><v>0":" ><v>"+values[i])+"</v></c>";
        return row+"</row>";
    }
    static Map Sheet(string top,string bottom){
        string ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        string body=top+Row(3,"公司型号","数量","备注","产品要求","包材要求")+Row(4,"共享","1","经办人","错误姓名","防潮袋")+Row(5,"GY5000","1","下单日期","2000-01-01")+bottom;
        var data=Zip("xl/workbook.xml","<workbook xmlns='"+ns+"' xmlns:r='http://schemas.openxmlformats.org/officeDocument/2006/relationships'><sheets><sheet name='虚构' r:id='表'/></sheets></workbook>",
            "xl/_rels/workbook.xml.rels","<Relationships xmlns='http://schemas.openxmlformats.org/package/2006/relationships'><Relationship Id='表' Target='sheet.xml'/></Relationships>",
            "xl/sharedStrings.xml","<sst xmlns='"+ns+"'><si><r><t>GY3624</t></r><rPh><t>注音</t></rPh></si></sst>",
            "xl/sheet.xml","<worksheet xmlns='"+ns+"'><sheetData>"+body+"</sheetData></worksheet>");
        return First(ProductionPreview.Read(data,"虚构.xlsx"),"sheets");
    }
    static string Value(Map sheet,string name){return (string)((Map)((Map)sheet["fields"])[name])["value"];}
    static void Production(){
        var sheet=Sheet(Row(1,"经办人","表头姓名"),Row(6,"注意事项")+Row(7,"","单独包装")+Row(8,"经办人","表尾姓名","下单日期","2026-11-14"));
        var rows=(object[])sheet["items"];
        Check(rows.Length==2&&(string)((Map)rows[0])["model"]=="GY3624","注音混入型号或明细行数错误");
        Check(Value(sheet,"sourceOperator")=="表头姓名"&&Value(sheet,"orderDate")=="2026-11-14"&&Value(sheet,"notes")=="单独包装","表头优先或表尾回退错误");
        sheet=Sheet("",Row(6,"备注")+Row(7,"经办人","表尾姓名"));
        Check(Value(sheet,"sourceOperator")=="表尾姓名"&&Value(sheet,"notes")==""&&Value(sheet,"orderDate")=="","误抓其他字段或明细");
        sheet=Sheet("",Row(8,"","","备注","包装：单独装箱"));
        Check(Value(sheet,"notes")=="包装：单独装箱"&&Value(sheet,"sourceOperator")=="","未找到无结束标志的表尾或误删带冒号的说明");
    }
    static void Account(string dir){
        var fields=new Map{{"username","fiction"},{"name","虚构用户"},{"password","OnlyForTest123"}};
        Accounts.Create(dir,fields,null);
        string first,second;
        var current=Accounts.Login(dir,fields,out first);
        Accounts.Login(dir,fields,out second);
        string cookie="ow_session="+first,other="ow_session="+second;
        Reject(()=>Accounts.UpdateProfile(dir,new Map{{"name"," "}},current),"姓名");
        Accounts.UpdateProfile(dir,new Map{{"name","  测试姓名  "}},current);
        Check((string)Accounts.Current(other)["name"]=="测试姓名"&&(string)Accounts.Current(cookie)["name"]=="测试姓名","会话姓名未同步");
        var list=Accounts.List(dir);
        Check(list.Count==1&&list[0].Count==4&&new[]{"id","username","name","createdAt"}.All(list[0].ContainsKey),"公开字段错误");
        var change=new Map{{"currentPassword","虚构错误密码"},{"newPassword","NewTest456"}};
        Reject(()=>Accounts.ChangePassword(dir,change,current,cookie),"原密码不正确");
        change["currentPassword"]=fields["password"];
        Accounts.ChangePassword(dir,change,current,cookie);
        Check(Accounts.Current(other)==null&&Accounts.Current(cookie)!=null,"修改密码未正确处理会话");
        Reject(()=>Accounts.Login(dir,fields,out second),"账号或密码不正确");
        fields["password"]=change["newPassword"];
        Check(Accounts.Login(dir,fields,out second)!=null,"新密码无法登录");
    }
    static int Main(string[] args){
        try{
            if(args[0]=="documents")Documents();
            else if(args[0]=="production")Production();
            else if(args[0]=="account"){
                string dir=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"fictional-accounts");
                if(Directory.Exists(dir))throw new Exception("测试目录已存在");
                Directory.CreateDirectory(dir);Account(dir);
            }else throw new Exception("未知测试项");
            return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
    }
}
