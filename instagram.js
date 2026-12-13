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
export const invalidIG='請填寫 IG 帳號或個人檔案網址，例如 @ray.photo。請勿貼上作品連結。'
