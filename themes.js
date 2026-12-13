import L from 'leaflet'
import {leafletLayer,PolygonSymbolizer,LineSymbolizer,CenteredTextSymbolizer,LineLabelSymbolizer} from 'protomaps-leaflet'
import {Converter} from 'opencc-js/cn2t'

// The Leaflet frontend uses the global Leaflet namespace.
window.L = L
export const traditional = Converter({from:'cn',to:'tw'})
export function placeName(p){
 return p['name:zh-Hant'] || p['name:zh-TW'] ||
   traditional(p['name:zh'] || p['name:zh-Hans'] || '') || p.name || p['name:en'] || ''
}
function labelProps(z,f){
 f.props.displayName ??= placeName(f.props)
 return ['displayName']
}

function style(simple){
 const paintRules=[], labelRules=[]
 const match=classes=>(z,f)=>classes.includes(f.props.class)
 function fill(dataLayer,color,classes,minzoom=0){
  paintRules.push({dataLayer,minzoom,filter:classes&&match(classes),symbolizer:new PolygonSymbolizer({fill:color})})
 }
 function line(dataLayer,color,width,minzoom,filter){
  paintRules.push({dataLayer,minzoom,filter,symbolizer:new LineSymbolizer({color,width})})
 }
 const water=simple?'#cecece':'#aad3df'
 const tree=simple?'#e3e3e3':'#add19e'
 if(!simple){
  fill('landuse','#e7e6e4',['residential','suburb','neighbourhood'])
  fill('landuse','#e9dce5',['industrial','commercial'])
  fill('landcover','#e4e7c8',['farmland','agriculture'])
  fill('landcover','#f4eaca',['sand'])
 }
 fill('landcover',simple?'#ededed':'#ccebc2',['grass','meadow','bush'])
 fill('landcover',tree,['wood','forest'])
 fill('landuse',tree,['forest','park','recreation_ground','village_green','grass'])
 fill('water',water)
 line('waterway',water,z=>z<12?1:2,9)
 fill('building',simple?'#dfdfdf':'#d9d0c9',null,15)
 line('boundary',simple?'#ababab':'#ae9cb4',1,2,(z,f)=>f.props.admin_level<= (z<7?2:z<11?4:6))
 const roads=[
  [['path','track','service'],simple?17:15,'#fff',.55],
  [['minor','unclassified','residential'],simple?14:12,'#fff',.75],
  [['tertiary'],simple?12:10,'#fff',1],
  [['secondary'],10,'#fff6c4',1.2],
  [['primary'],8,'#f9cd9e',1.5],
  [['motorway','trunk'],6,'#ec91a6',1.9]
 ]
 for(const [classes,min,color,size] of roads){
  const width=z=>Math.max(.65,size*2**((z-11)/3))
  if(!simple||size>1)line('transportation',simple?'#bcbcbc':'#c1b6aa',z=>width(z)+1,min,match(classes))
  line('transportation',simple?'#ffffff':color,width,min,match(classes))
 }
 if(!simple)line('transportation','#958f90',1.3,12,match(['rail','transit']))
 function label(dataLayer,minzoom,size,color,classes,along=false){
  if(simple)color=size>=15?'#111111':size>=14?'#353535':'#555555'
  const Label=along?LineLabelSymbolizer:CenteredTextSymbolizer
  const font=(size>=15?'bold ':'')+size+'px "Microsoft JhengHei","PingFang TC",sans-serif'
  labelRules.push({dataLayer,minzoom,filter:classes&&match(classes),symbolizer:new Label({font,labelProps,fill:color,stroke:'#fff',width:2})})
 }
 label('place',2,17,'#545669',['country'])
 label('place',4,16,'#505765',['state','province'])
 label('place',5,17,'#323f47',['city'])
 label('place',8,14,'#465359',['town'])
 label('place',10,14,'#516068',['suburb','quarter','borough','district'])
 label('place',simple?13:11,12,'#596369',['village','neighbourhood','hamlet','island'])
 label('transportation_name',simple?14:12,12,'#616365',null,true)
 label('water_name',9,13,'#517f99')
 if(!simple){
  label('mountain_peak',12,12,'#54724f')
  label('poi',15,12,'#876549')
 }
 return {backgroundColor:simple?'#f6f6f6':'#f2efe9',paintRules,labelRules}
}
const osm='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
let theme='simple'
try{if(localStorage.getItem('mapTheme')==='classic')theme='classic'}catch{}
const source=fetch('https://tiles.openfreemap.org/planet',{signal:AbortSignal.timeout(9000)})
 .then(async r=>{
  const url=(await r.json()).tiles[0]
  if(!url.startsWith('https://tiles.openfreemap.org/'))throw Error()
  return url
 }).catch(()=>null)

export function base(map,controls=false){
 let layer
 const maxZoom=controls?19:21
 map.setMinZoom(2).setMaxZoom(maxZoom)
 const target=map.getContainer()
 const draw=async()=>{
  target.dataset.theme=theme
  const url=await source
  if(!target.isConnected)return
  if(layer)map.removeLayer(layer)
  const simple=theme==='simple'
  layer=url?leafletLayer({
   url,maxDataZoom:14,maxZoom,maxNativeZoom:19,tileDelay:0,...style(simple),
   attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · '+osm
  }):L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
   maxZoom,maxNativeZoom:19,attribution:osm,className:simple?'muted':''
  })
  layer.addTo(map)
 }
 if(controls){
  const picker=L.control({position:'topright'})
  picker.onAdd=()=>{
   const group=L.DomUtil.create('div','themes')
   group.setAttribute('role','group')
   group.setAttribute('aria-label','地圖主題')
   function update(){
    for(const b of group.children)b.setAttribute('aria-pressed',String(b.value===theme))
   }
   for(const [key,name] of [['simple','簡約'],['classic','經典']]){
    const b=L.DomUtil.create('button','',group)
    b.textContent=name
    b.value=key
    b.onclick=()=>{
     if(theme===key)return
     theme=key
     try{localStorage.setItem('mapTheme',key)}catch{}
     update()
     draw()
    }
   }
   update()
   L.DomEvent.disableClickPropagation(group)
   return group
  }
  picker.addTo(map)
 }
 draw()
}
