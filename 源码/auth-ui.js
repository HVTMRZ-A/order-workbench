'use strict';
let accountSession=null,accountPromise=null,accountResolve=null,accountCreating=false,accountBootstrap=false,accountSwitching=false,accountFormBusy=false;
const aq=s=>document.querySelector(s);
async function accountApi(route,body){const response=await fetch('api/auth/'+route,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Workbench-Token':location.pathname.split('/').filter(Boolean)[0]},body:body===undefined?undefined:JSON.stringify(body)});let result;try{result=await response.json();}catch{throw Error('账户服务返回异常，请保留窗口后重试。');}if(!response.ok)throw Error(result.error||'账户操作未完成');return result;}
function renderAccount(){aq('#account-current').textContent=accountSession?accountSession.name+' · '+accountSession.username:'登录账户';aq('#account-current').title=accountSession?'当前登录账户：'+accountSession.username:'登录后记录操作人';const el=aq('#settings-account-name');if(el)el.textContent=accountSession?accountSession.name+'（'+accountSession.username+'）':'尚未登录';}
function showAccountForm(create,bootstrap=false){
 accountCreating=create;accountBootstrap=bootstrap;accountSwitching=!create&&!!accountSession;const form=aq('#account-form');form.reset();aq('#account-title').textContent=create?(bootstrap?'创建首个本机账户':'添加本机账户'):accountSwitching?'切换账户':'登录订单工作台';aq('#account-intro').textContent=bootstrap?'已有订单会保留。创建账户后，后续修改和风险确认将记录到实际登录账户。':create?'新账户与现有账户共用本机订单数据，各自的操作分别留痕。创建后会切换到新账户。':accountSwitching?'输入要切换的账号和密码。验证成功前仍保留当前账户，取消可直接返回。':'使用本机账户登录。修改记录和缺料号风险确认会记到当前账户名下。';aq('#account-name-row').hidden=!create;aq('#account-name').required=create;aq('#account-submit').textContent=create?'创建并登录':accountSwitching?'验证并切换':'登录';aq('#account-password').autocomplete=create?'new-password':'current-password';aq('#account-note').textContent='';aq('#account-back').hidden=!accountSession;aq('#account-back').textContent=accountSwitching?'取消切换':'返回';document.body.classList.toggle('account-locked',!accountSession);if(!aq('#account-dialog').open)aq('#account-dialog').showModal();
}
async function ensureAccount(){
 if(accountSession)return accountSession;if(accountPromise)return accountPromise;
 accountPromise=(async()=>{const status=await accountApi('me');if(status.user){accountSession=status.user;renderAccount();document.body.classList.remove('account-locked');return accountSession;}return new Promise(resolve=>{accountResolve=resolve;showAccountForm(!status.hasUsers,!status.hasUsers);});})();
 try{return await accountPromise;}finally{accountPromise=null;}
}
aq('#account-form').addEventListener('submit',async e=>{
 e.preventDefault();if(accountFormBusy||!e.target.reportValidity())return;accountFormBusy=true;const button=aq('#account-submit');button.disabled=true;aq('#account-back').disabled=true;aq('#account-note').textContent='正在验证账户…';
 try{const fields={username:aq('#account-username').value.trim(),name:aq('#account-name').value.trim(),password:aq('#account-password').value};if(accountCreating)await accountApi('create',fields);const r=await accountApi('login',fields);accountSession=r.user;aq('#account-password').value='';renderAccount();aq('#account-dialog').close();document.body.classList.remove('account-locked');if(accountResolve){accountResolve(accountSession);accountResolve=null;}aq('#account-note').textContent='';}
 catch(error){aq('#account-note').textContent=error.message;}finally{accountFormBusy=false;button.disabled=false;aq('#account-back').disabled=false;}
});
aq('#account-dialog').addEventListener('cancel',e=>{e.preventDefault();if(accountSession&&!accountFormBusy){aq('#account-password').value='';aq('#account-dialog').close();}});aq('#account-back').onclick=()=>{if(accountSession&&!accountFormBusy){aq('#account-password').value='';aq('#account-dialog').close();}};
async function switchAccount(create=false,username=''){
 if(accountFormBusy)return;
 if(typeof hasPendingChanges==='function'&&(hasPendingChanges()||saving||evidenceBusy)){toast('请先保存或取消当前编辑，再切换或添加账户。',true);return;}
 if(aq('#settings-dialog').open)cancelSettings();
 if(create){showAccountForm(true);return;}
 showAccountForm(false);
 if(username){aq('#account-username').value=username;aq('#account-password').focus();}
}
function openAccountMenu(){if(!accountSession){void ensureAccount();return;}if(aq('dialog[open]'))return;aq('#account-menu-user').textContent=accountSession.name;aq('#account-menu-id').textContent='账号：'+accountSession.username;aq('#account-list').open=false;aq('#account-menu').showModal();}
function closeAccountMenu(){aq('#account-menu').close();}
async function logoutAccount(){
 if(typeof hasPendingChanges==='function'&&(hasPendingChanges()||saving||evidenceBusy)){toast('请先保存或取消当前编辑，再退出登录。',true);return;}
 if(aq('#settings-dialog').open)cancelSettings();closeAccountMenu();
 try{await accountApi('logout',{});accountSession=null;renderAccount();await ensureAccount();if(typeof render==='function')render();}catch(e){toast(e.message,true);}
}
async function exitFromAccount(){
 if(accountFormBusy)return;
 if(window.chrome?.webview){window.chrome.webview.postMessage({type:'request-close'});return;}
 if(accountSession){aq('#quit').click();return;}
 try{const token=location.pathname.split('/').filter(Boolean)[0],r=await fetch('api/quit',{method:'POST',headers:{'Content-Type':'application/json','X-Workbench-Token':token},body:'{}'});if(!r.ok)throw Error('退出未完成，请重试。');if(window.workbench)window.workbench.allowClose();document.body.innerHTML='<div class="error-screen"><h1>工作台已退出</h1><p>数据已保留，可关闭此窗口。</p></div>';}catch(e){aq('#account-note').textContent=e.message;}
}
aq('#account-current').onclick=openAccountMenu;aq('#account-switch').onclick=()=>switchAccount(false);aq('#account-add').onclick=()=>switchAccount(true);
aq('#account-menu-close').onclick=closeAccountMenu;aq('#account-menu-switch').onclick=()=>{closeAccountMenu();void switchAccount(false);};aq('#account-menu-add').onclick=()=>{closeAccountMenu();void switchAccount(true);};aq('#account-menu-logout').onclick=logoutAccount;aq('#account-menu-exit').onclick=exitFromAccount;aq('#account-exit').onclick=exitFromAccount;

function accountEditBlocked(){
 return accountFormBusy||hasPendingChanges()||saving||evidenceBusy;
}
function openAccountEdit(mode){
 if(!accountSession||accountEditBlocked()){
  closeAccountMenu();toast('请先保存或取消当前编辑，再修改账户资料。',true);return;
 }
 closeAccountMenu();
 const form=aq('#account-edit-form'),profile=mode==='profile';
 form.reset();form.dataset.mode=mode;
 aq('#account-edit-user').textContent='本机账户 · '+accountSession.username;
 aq('#account-edit-title').textContent=profile?'修改姓名':'修改密码';
 aq('#account-edit-intro').textContent=profile?'新姓名用于后续操作记录，已有记录保留原姓名。':'新密码需为 8 至 128 个字符。保存后，其他窗口的独立登录会话将失效。';
 aq('#account-edit-note').textContent='';
 for(const input of form.querySelectorAll('input')){
  input.disabled=input.closest('label').hidden=(input.type==='password')===profile;
 }
 aq('#account-edit-name').value=accountSession.name;
 aq('#account-edit').showModal();
 form.querySelector('input:enabled').focus();
}
aq('#account-menu-profile').onclick=()=>openAccountEdit('profile');
aq('#account-menu-password').onclick=()=>openAccountEdit('password');
aq('#account-edit-cancel').onclick=()=>{if(!accountFormBusy)aq('#account-edit').close();};
aq('#account-edit').addEventListener('cancel',event=>{if(accountFormBusy)event.preventDefault();});
aq('#account-edit').addEventListener('close',()=>aq('#account-edit-form').reset());
aq('#account-edit-form').onsubmit=async event=>{
 event.preventDefault();
 const form=event.currentTarget,note=aq('#account-edit-note');
 if(accountFormBusy||!form.reportValidity())return;
 if(accountEditBlocked()){note.textContent='请先完成正在进行的编辑。';return;}
 const mode=form.dataset.mode,profile=mode==='profile';
 const name=aq('#account-edit-name').value.trim();
 const currentPassword=aq('#account-old-password').value,newPassword=aq('#account-new-password').value;
 if(profile&&!name){note.textContent='请填写账户姓名。';return;}
 if(!profile&&currentPassword===newPassword){note.textContent='新密码不能与原密码相同。';return;}
 if(!profile&&newPassword!==aq('#account-confirm-password').value){note.textContent='两次输入的新密码不一致。';return;}
 accountFormBusy=true;note.textContent='正在保存…';
 aq('#account-edit-save').disabled=aq('#account-edit-cancel').disabled=true;
 try{
  const result=await accountApi(mode,profile?{name}:{currentPassword,newPassword});
  accountSession=result.user;renderAccount();aq('#account-edit').close();
  toast(profile?'账户姓名已修改':'密码已修改，当前登录仍然有效。');
 }catch(error){note.textContent=error.message;}
 finally{
  accountFormBusy=false;
  aq('#account-edit-save').disabled=aq('#account-edit-cancel').disabled=false;
 }
};
aq('#account-list').ontoggle=async event=>{
 if(!event.target.open)return;
 const list=aq('#account-list-items');
 list.textContent='正在读取本机账户…';
 try{
  const {users}=await accountApi('list');
  list.replaceChildren();
  for(const user of users){
   const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');
   label.textContent=user.name+'（'+user.username+'）';
   button.type='button';button.className='secondary small';
   button.disabled=user.id===accountSession?.id;
   button.textContent=button.disabled?'当前账户':'切换';
   button.onclick=()=>{closeAccountMenu();void switchAccount(false,user.username);};
   row.append(label,button);list.append(row);
  }
 }catch(error){list.textContent=error.message;}
};
