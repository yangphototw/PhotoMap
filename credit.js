import {handle,invalidIG,coauthors} from './instagram.js'
import {profileKey,accounts,changeIG} from './preferences.js'
import './credit.css'

export const igField='<section class="ig-entry"><label class="ig-field">Instagram（選填）<input name="instagram" placeholder="@帳號或個人檔案網址" maxlength="512" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"><small>填寫後會公開連結到你的 IG，並標示「未驗證」。</small></label><div class="ig-switch"></div><details class="ig-team"><summary>＋ 共同攝影師署名</summary><label>共同攝影師 IG<input name="collaborators" maxlength="256" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="@帳號一、@帳號二"></label><small>以逗號或空格分隔，最多 5 位。請先取得同意，署名會公開，不會授予編輯權限。</small></details></section>'

export function setupIG(form,initial,team=[]){
 const {preferred}=accounts()
 let previous=JSON.stringify(accounts())
 let lastPreferred=preferred
 let manual=false
 const fresh=initial===undefined
 const picker=form.querySelector('.ig-switch')
 const extra=form.elements.namedItem('collaborators')
 const members=()=>coauthors(extra.value.split(/[\s,，、]+/).filter(Boolean),handle(input.value))
 extra.value=team.map(name=>'@'+name).join('、')
 if(team.length)extra.closest('details').open=true
 const validate=()=>extra.setCustomValidity(members()?'':'請輸入有效的 IG 帳號，最多 5 位。')
 extra.oninput=validate
 const input=form.elements.namedItem('instagram')
 if(initial===undefined){
  initial=preferred
  input.dataset.fixed=preferred.startsWith('@')?'yes':''
  input.nextElementSibling.textContent='帳號會公開並標示「未驗證」。可到「我的紀錄」管理常用帳號。'
 }
 const name=handle(initial)
 input.value=name?'@'+name:''
 const refresh=()=>{
  for(const b of picker.querySelectorAll('[data-name]'))b.setAttribute('aria-pressed',handle(input.value)===b.dataset.name)
  validate()
 }
 const manage=document.createElement('button')
 manage.type='button';manage.className='manage-ig';manage.textContent='管理常用帳號'
 const renderPicker=()=>{
  picker.replaceChildren()
  const {names,preferred}=accounts()
  for(const n of names){
   const b=document.createElement('button')
   b.type='button';b.dataset.name=n;b.textContent='@'+n+(preferred==='@'+n?' · 預設':'')
   b.onclick=()=>{input.value='@'+n;input.dispatchEvent(new Event('input',{bubbles:true}))}
   picker.append(b)
  }
  picker.append(manage)
  refresh()
 }
 manage.onclick=()=>{
  const settings=document.querySelector('#igSettings')
  document.querySelector('#storage').click()
  settings.open=true
  settings.scrollIntoView({block:'nearest'})
 }
 input.closest('.ig-entry').addEventListener('accounts-changed',()=>{
  const settings=accounts(),signature=JSON.stringify(settings)
  if(signature===previous)return
  previous=signature
  const current=settings.preferred
  if(fresh&&current!==lastPreferred&&(!manual||document.querySelector('#account').open)){
   input.dataset.fixed=current.startsWith('@')?'yes':''
   input.value=current?'@'+handle(current):''
   input.dispatchEvent(new Event('input',{bubbles:true}))
   manual=false
  }
  lastPreferred=current
  renderPicker()
 })
 input.oninput=()=>{manual=true;input.setCustomValidity(handle(input.value)===null?invalidIG:'');refresh()}
 input.addEventListener('ig-prefill',refresh)
 renderPicker()
 input.onblur=()=>{
  const name=handle(input.value)
  if(name)input.value='@'+name
 }
 return ()=>({instagram:handle(input.value),collaborators:members()})
}
export function rememberIG(name,key){
 if(key!==profileKey()||accounts().preferred.startsWith('@'))return
 if(accounts().preferred!==(name||''))changeIG({'*':name||''})
}
export function credit(spot){
 const name=handle(spot.instagram)
 const others=coauthors(spot.collaborators||[],name)||[]
 if(!name&&!others.length)return ''
 return '<section class="ig-credits">'+(name?link(name):'')+others.map(n=>link(n,true)).join('')+'</section>'
}
function link(name,collab=false){
 return `<a class="ig-credit" href="https://www.instagram.com/${name}/" target="_blank" rel="noopener noreferrer" draggable="false" aria-label="前往 Instagram @${name}（未驗證）"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2" width="16" height="16" rx="5"/><circle cx="10" cy="10" r="3.6"/><circle cx="15" cy="5.2" r=".45"/></svg><span>${collab?'共同攝影 · ':''}@${name}</span><em>未驗證</em></a>`
}
