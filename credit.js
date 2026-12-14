import {handle,invalidIG,coauthors,postUrl} from './instagram.js'
import {profileKey,accounts,changeIG} from './preferences.js'
import './credit.css'

export const igField='<section class="ig-entry"><label class="ig-field"><span class="ig-label">Instagram 署名（選填）</span><input name="instagram" placeholder="@帳號、個人檔案網址或多位作者" maxlength="512" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"><small>填寫後會公開連結到你的 IG，並標示「未驗證」。</small></label><div class="ig-switch"></div><details class="ig-team"><summary>＋ 共同攝影師署名</summary><label>共同攝影師 IG<input name="collaborators" maxlength="256" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="@帳號一、@帳號二"></label><small>以逗號或空格分隔，最多 5 位。請先取得同意，署名會公開，不會授予編輯權限。</small></details><label class="ig-primary" hidden>主要署名<select name="primaryIG"></select><small>其餘帳號將列為共同攝影師，可在上方移除。</small></label></section>'

const split=value=>value.trim().split(/(?:\s+(?:和|與|and|&)\s+|[\s,，、和與]+)/i).filter(Boolean)
export function selectedAuthors(form){
 const main=handle(form.elements.namedItem('instagram').value)
 const others=coauthors(split(form.elements.namedItem('collaborators').value),main)
 return main===null||!others?null:[main,...others].filter(Boolean)
}
export function setupIG(form,initial,team=[]){
 const {preferred}=accounts()
 let previous=JSON.stringify(accounts())
 let lastPreferred=preferred
 let manual=false
 const fresh=initial===undefined
 const picker=form.querySelector('.ig-switch')
 const extra=form.elements.namedItem('collaborators')
 const selector=form.elements.namedItem('primaryIG')

 const members=()=>coauthors(split(extra.value),handle(input.value))
 extra.value=team.map(name=>'@'+name).join('、')
 if(team.length)extra.closest('details').open=true
 let choose=false
 const validate=()=>{
  const others=members(),name=handle(input.value)
  extra.setCustomValidity(others?'':'請輸入有效的 IG 帳號，最多 5 位。')
  const names=[name,...(others||[])].filter(Boolean)
  selector.parentElement.hidden=selector.disabled=names.length<2
  if(selector.disabled)choose=false
  selector.replaceChildren()
  if(choose)selector.add(new Option('請選擇主要作者',''))
  for(const n of names)selector.add(new Option('@'+n,n))
  selector.required=!selector.disabled
  selector.value=choose?'':name||names[0]||''
  const post=form.elements.namedItem('post')
  const hasPost=!!(post&&!post.disabled&&postUrl(post.value))
  const alias=form.querySelector('[name=nickname],[name=author]')
  const useIG=post.required||hasPost||names.length>0
  ;(alias.closest('label')||alias).hidden=useIG
  alias.disabled=useIG
  input.required=hasPost&&!others?.length
  form.querySelector('.ig-label').textContent=hasPost?'Instagram 署名':'Instagram 署名（選填）'
  alias.placeholder='公開署名（選填）'
 }
 extra.oninput=validate
 form.querySelector('[name=nickname],[name=author]').addEventListener('input',validate)
 form.addEventListener('postchange',validate)
 const input=form.elements.namedItem('instagram')
 if(initial===undefined){
  initial=preferred
  input.dataset.fixed=preferred.startsWith('@')?'yes':''
  input.nextElementSibling.textContent='公開顯示 IG 連結，標示為未驗證。'
 }
 const name=handle(initial)
 input.value=name?'@'+name:''
 const refresh=()=>{
  for(const b of picker.querySelectorAll('[data-name]'))b.setAttribute('aria-pressed',handle(input.value)===b.dataset.name)
  validate()
 }
 const manage=document.createElement('button')
 manage.type='button';manage.className='manage-ig';manage.textContent='管理帳號'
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
 const setTeam=(primary,others)=>{
  input.value='@'+primary
  extra.value=others.map(n=>'@'+n).join('、')
  extra.closest('details').open=!!others.length
 }
 selector.onchange=()=>{
  const primary=selector.value
  if(!primary)return
  const others=[handle(input.value),...(members()||[])].filter(n=>n&&n!==primary)
  setTeam(primary,others)
  input.dispatchEvent(new Event('input',{bubbles:true}))
 }
 input.oninput=event=>{
  manual=true;choose=false
  if(handle(input.value)===null&&!event.isComposing&&event.data?.length!==1){
   const values=split(input.value)
   const first=handle(values[0])
   const others=first&&values.length>1&&coauthors([...values.slice(1),...split(extra.value)],first)
   if(others){setTeam(first,others);choose=!!others.length}
  }
  input.setCustomValidity(handle(input.value)===null?invalidIG:'')
  refresh()
 }
 input.addEventListener('ig-prefill',refresh)
 renderPicker()
 input.onchange=()=>{
  if(handle(input.value)===null)input.dispatchEvent(new Event('input',{bubbles:true}))
 }
 input.onblur=()=>{
  const name=handle(input.value)
  if(name)input.value='@'+name
 }
 return ()=>{
  const team=members()||[]
  const instagram=handle(input.value)||team.shift()||''
  return {instagram,collaborators:team}
 }
}
export function rememberIG(name,key){
 if(key!==profileKey()||accounts().preferred.startsWith('@'))return
 if(accounts().preferred!==(name||''))changeIG({'*':name||''})
}
export function credit(spot){
 const name=handle(spot.instagram)
 const others=coauthors(spot.collaborators||[],name)||[]
 if(!name&&!others.length){
  const url=postUrl(spot.post)
  return url&&spot.author==='Instagram 貼文'?'<section class="ig-credits"><a class="ig-credit" target="_blank" rel="noopener noreferrer" href="'+url+'">在 IG 查看作者 ↗</a></section>':''
 }
 return '<section class="ig-credits">'+(name?link(name):'')+others.map(n=>link(n,true)).join('')+'</section>'
}
function link(name,collab=false){
 return `<a class="ig-credit" href="https://www.instagram.com/${name}/" target="_blank" rel="noopener noreferrer" draggable="false" aria-label="前往 Instagram @${name}（未驗證）"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2" width="16" height="16" rx="5"/><circle cx="10" cy="10" r="3.6"/><circle cx="15" cy="5.2" r=".45"/></svg><span>${collab?'共同攝影 · ':''}@${name}</span><em>未驗證</em></a>`
}
