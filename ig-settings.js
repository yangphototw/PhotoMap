import {handle,invalidIG} from './instagram.js'

// '@name' stores a membership flag. '*' stores a pinned @name or the last unpinned name.
export function accountSettings(read,write){
 const root=document.querySelector('#igSettings')
 root.innerHTML=`<summary>Instagram 帳號設定</summary>
 <p>常用帳號只供你選取。登入 Google 可跨裝置同步。只有送出作品時選用的署名會公開。</p>
 <div id="igList"></div>
 <form id="addIG"><input required maxlength="512" placeholder="@帳號或個人檔案網址" aria-label="新增 IG 帳號" spellcheck="false" autocapitalize="none" autocomplete="off"><button>新增</button></form>
 <small id="igStatus" role="status"></small>`
 const list=root.querySelector('#igList'),form=root.querySelector('form'),input=form.querySelector('input'),status=root.querySelector('#igStatus')
 let last
 function render(){
  const {names,preferred}=read()
  const key=JSON.stringify([names,preferred])
  if(last===key)return
  last=key
  list.replaceChildren()
  for(const name of names){
   const row=document.createElement('div'),title=document.createElement('strong')
   title.textContent='@'+name
   row.append(title)
   const action=(label,fn)=>{
    const button=document.createElement('button')
    button.type='button';button.textContent=label;button.onclick=fn
    row.append(button)
   }
   const active=preferred==='@'+name
   action(active?'預設 ✓':'設為預設',()=>{
    write({'*':active?'':'@'+name})
   })
   action('移除',()=>{
    const changes={['@'+name]:0}
    if(handle(preferred)===name)changes['*']=''
    write(changes)
   })
   list.append(row)
  }
  status.textContent=preferred.startsWith('@')?'預設使用 '+preferred+'，點「預設 ✓」可取消固定。':'未固定帳號時，會帶入上次投稿的署名。'
 }
 form.onsubmit=e=>{
  e.preventDefault()
  const name=handle(input.value)
  if(!name){status.textContent=invalidIG;return}
  const {names,preferred}=read()
  if(names.includes(name)){status.textContent='這個帳號已在清單中。';return}
  const changes={['@'+name]:1}
  if(!preferred.startsWith('@'))changes['*']='@'+name
  input.value=''
  write(changes)
 }
 return render
}
