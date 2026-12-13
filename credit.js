import {handle,invalidIG} from './instagram.js'
import {profileKey} from './preferences.js'
import './credit.css'

export const igField='<label class="ig-field">Instagram（選填）<input name="instagram" placeholder="@帳號或個人檔案網址" maxlength="512" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"><small>填寫後會公開連結到你的 IG，並標示「未驗證」。</small></label>'

export function setupIG(form,initial){
 const input=form.elements.namedItem('instagram')
 if(initial===undefined){
  try{initial=localStorage.getItem(profileKey())}catch{}
  input.nextElementSibling.textContent='帳號會公開並標示「未驗證」。此瀏覽器下次會自動帶入，留空投稿即可清除。'
 }
 const name=handle(initial)
 input.value=name?'@'+name:''
 input.oninput=()=>input.setCustomValidity(handle(input.value)===null?invalidIG:'')
 input.onblur=()=>{
  const name=handle(input.value)
  if(name)input.value='@'+name
 }
 return ()=>handle(input.value)
}
export function rememberIG(name,key){
 if(key!==profileKey())return
 try{
  if(name)localStorage.setItem(key,name)
  else localStorage.removeItem(key)
 }catch{}
}
export function credit(spot){
 const name=handle(spot.instagram)
 if(!name)return ''
 return `<a class="ig-credit" href="https://www.instagram.com/${name}/" target="_blank" rel="noopener noreferrer" draggable="false" aria-label="前往 Instagram @${name}（未驗證）"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2" width="16" height="16" rx="5"/><circle cx="10" cy="10" r="3.6"/><circle cx="15" cy="5.2" r=".45"/></svg><span>@${name}</span><em>未驗證</em></a>`
}
