// Only the normalized handle is sent to the catalog. Never use a submitted URL as href.
export function handle(value){
 if(typeof value!=='string'||value.length>512)return null
 const text=value.trim()
 if(!text)return ''
 const path=text.match(/^(?:https:\/\/)?(?:www\.|m\.)?instagram\.com\/([a-z0-9._]+)\/?(?:[?#].*)?$/i)
 const name=(path?.[1]??text.replace(/^[@＠]/,'')).toLowerCase()
 if(!/^[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?$/.test(name)||name.includes('..'))return null
 return /^(p|reel|reels|stories|explore|direct|accounts|share|tv|about|developer|legal|challenge|oauth|web|api)$/.test(name)?null:name
}
export function postUrl(value){
 if(typeof value!=='string'||value.length>1024)return null
 if(!value.trim())return ''
 const match=value.trim().match(/^(?:https:\/\/)?(?:www\.|m\.)?instagram\.com\/(?:[a-z0-9._]{1,30}\/)?(p|reel|tv)\/([a-z0-9_-]{5,64})\/?(?:[?#].*)?$/i)
 return match?'https://www.instagram.com/'+match[1].toLowerCase()+'/'+match[2]+'/':null
}
export function postHandle(text){
 if(!postUrl(text))return ''
 return handle(text.trim().match(/instagram\.com\/([a-z0-9._]+)\/(?:p|reel|tv)\//i)?.[1]||'')||''
}
export const invalidPost='請貼上 Instagram 貼文或 Reel 的直接網址，例如 instagram.com/p/作品編號/'
export function coauthors(values,primary){
 if(!Array.isArray(values))return null
 const result=new Set()
 for(const value of values){
  const name=handle(value)
  if(!name)return null
  if(name!==primary)result.add(name)
 }
 return result.size<=5?[...result]:null
}
export const invalidIG='請填寫 IG 帳號或個人檔案網址，例如 @ray.photo。請勿貼上作品連結。'
