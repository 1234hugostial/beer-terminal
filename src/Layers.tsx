import { latest, series, fmt, formatPoint, rankPeriod, BREWER_NAMES, type Companies, type LibCountry, type Library } from './Library'

export type MapLayer = { title:string; fills:Map<string,string>; tips:Map<string,string>; legend:Array<[string,string]>; note:string }
export type LayerMode = 'trend'|'brand'|'company'

const entries=(library:Library)=>Object.entries(library.countries).map(([code,c])=>[c.mapId??code,c] as const)
const signed=(v:number)=>`${v>0?'+':''}${fmt(Math.round(v*10)/10)}%`

// Change between the first and last year of one series, using a single source so methods are not mixed.
function change(country:LibCountry|undefined,id:string) {
  const all=(country?.points.filter(p=>p.i===id&&/^\d{4}$/.test(p.y))??[])
  const source=[...all].sort((a,b)=>Number(b.y)-Number(a.y))[0]?.s
  const list=all.filter(p=>p.s===source).sort((a,b)=>Number(a.y)-Number(b.y))
  const first=list[0], last=list.at(-1)
  if(!first||!last||first.y===last.y||!Number(first.v))return null
  return {value:(Number(last.v)/Number(first.v)-1)*100,from:first.y,to:last.y}
}

type Trend = { id:string; name:string; definition:string; kind:'change'|'none'; get:(c:LibCountry|undefined)=>{value:number;from:string;to:string}|null }
export const TRENDS:Trend[]=[
  {id:'production',name:'Beer production · 2023 to 2024',definition:'Change in beer output between 2023 and 2024 (BarthHaas, some figures are publisher estimates).',kind:'change',get:c=>change(c,'beer_production_hl_barthhaas')},
  {id:'consumption',name:'Beer consumption volume',definition:'Change in beer consumed between the first and last year available. Periods differ: check the years for each country.',kind:'change',get:c=>change(c,'beer_volume_hl')},
  {id:'per-capita',name:'Consumption per capita',definition:'Change in litres of beer per person between the first and last year available. Periods differ by country, and a few source values do not match volume divided by population, so check before quoting.',kind:'change',get:c=>change(c,'beer_volume_per_capita_liters')},
  {id:'hops',name:'Hop crop · 2023 to 2024',definition:'Change in hop production in tonnes (BarthHaas). Only hop-growing countries are covered.',kind:'change',get:c=>c?.hops&&c.hops.production2023?{value:(c.hops.production2024/c.hops.production2023-1)*100,from:'2023',to:'2024'}:null},
  {id:'alcohol-free',name:'Alcohol-free beer',definition:'Growth of no- and low-alcohol beer. None of the integrated sources gives this by country yet.',kind:'none',get:()=>null}
]

const SCALE:Array<[number,string,string]>=[[-5,'#b0493c','Down more than 5%'],[-1,'#c98a6a','Down 1 to 5%'],[1,'#8a8f86','Stable (±1%)'],[5,'#7fa877','Up 1 to 5%'],[Infinity,'#3f8a55','Up more than 5%']]
const colour=(v:number)=>SCALE.find(([max])=>v<=max)![1]

export function trendLayer(library:Library,id:string):MapLayer {
  const trend=TRENDS.find(t=>t.id===id)??TRENDS[0]
  const fills=new Map<string,string>(), tips=new Map<string,string>()
  entries(library).forEach(([key,country])=>{
    const r=trend.get(country)
    if(r){fills.set(key,colour(r.value));tips.set(key,`${signed(r.value)} (${r.from} → ${r.to})`)}
  })
  return {title:trend.name,fills,tips,legend:trend.kind==='none'?[]:SCALE.map(([,c,t])=>[c,t]),note:trend.kind==='none'?'No country data for this trend yet':`${fills.size} countries with data`}
}

const brandKey=(name:string)=>name.replace(/ \(Mexico\)$/,'').replace(/^Corona Extra$/,'Corona')
export function brandNames(library:Library,listed:string[]) {
  const sourced=Object.values(library.countries).flatMap(c=>c.abiBrands?.map(b=>b.brand)??[])
  return [...new Set([...sourced,...listed.map(brandKey)])].sort((a,b)=>a.localeCompare(b))
}

export function brandLayer(library:Library,brand:string):MapLayer {
  const fills=new Map<string,string>(), tips=new Map<string,string>()
  entries(library).forEach(([key,country])=>{
    const found=country.abiBrands?.find(b=>b.brand===brand)
    if(found){fills.set(key,'#d89945');tips.set(key,`${brand} listed (SEC filing ${found.year})`)}
  })
  return {title:brand,fills,tips,legend:fills.size?[['#d89945','Brand listed for this country']]:[],note:fills.size?`${fills.size} countries · partial list, absence does not mean the brand is not sold`:'No country data for this brand'}
}

export function companyLayer(library:Library,company:string):MapLayer {
  const fills=new Map<string,string>(), tips=new Map<string,string>()
  if(company==='abi')entries(library).forEach(([key,country])=>{
    const brands=country.abiBrands
    if(!brands?.length)return
    fills.set(key,brands.length>=6?'#e8a84a':brands.length>=2?'#b9833f':'#7d6037')
    tips.set(key,brands.map(b=>b.brand).join(', '))
  })
  return {title:BREWER_NAMES[company],fills,tips,legend:fills.size?[['#7d6037','1 brand listed'],['#b9833f','2 to 5 brands'],['#e8a84a','6 brands or more']]:[],note:fills.size?`${fills.size} countries · partial list from AB InBev’s SEC filing`:'Brands by country are not sourced for this company yet'}
}

const GROWTH:Array<[string,string]>=[['organic_revenue_growth','Organic revenue growth'],['organic_volume_growth','Organic volume growth'],['ebitda_organic_growth','Organic EBITDA growth']]
export function CompanyEvolution({companies,id}:{companies:Companies;id:string}) {
  const rows=companies.entities[id]??[]
  const list=rows.filter(r=>GROWTH.some(g=>g[0]===r.metric)&&r.value!==''&&r.status!=='N/A')
  const periods=[...new Set(list.map(r=>r.period))].sort((a,b)=>rankPeriod(a)-rankPeriod(b))
  return <div className="layer-card"><div className="card-label">How {BREWER_NAMES[id]} is evolving</div>
    {periods.length?<table className="lib-table"><thead><tr><th/>{periods.map(p=><th key={p}>{p}</th>)}</tr></thead><tbody>{GROWTH.filter(([m])=>list.some(r=>r.metric===m)).map(([m,text])=><tr key={m}><td>{text}</td>{periods.map(p=>{const r=list.find(x=>x.metric===m&&x.period===p);return <td key={p} className="num" style={r?{color:Number(r.value)<0?'#d9806f':'#8fc19a'}:undefined}>{r?signed(Number(r.value)):'–'}</td>})}</tr>)}</tbody></table>:<p className="lib-note">No growth figures available.</p>}
  </div>
}

// Everything the sources say about one country, for the selected trend, brands and companies.
export function CountryLayers({library,name,onOpen}:{library:Library;name:string;onOpen?:()=>void}) {
  const country=Object.values(library.countries).find(c=>c.name===name)
  const production=latest(country,'beer_production_hl_barthhaas')
  const share=series(country,'beer_share_of_alcohol_range').at(-1)
  return <div className="layer-card"><div className="card-label">{name}</div>
    <dl className="lib-dl">{TRENDS.filter(t=>t.kind!=='none').map(t=>{const r=t.get(country);return <div key={t.id}><dt>{t.name}</dt><dd>{r?<>{signed(r.value)} <small>{r.from} → {r.to}</small></>:'Not available'}</dd></div>})}
      <div><dt>Production</dt><dd>{production?`${formatPoint(production)} hl (${production.y})`:'Not available'}</dd></div>
      <div><dt>Beer share of alcohol</dt><dd>{share?`${share.v} (${share.y})`:'Not available'}</dd></div>
      <div><dt>AB InBev brands</dt><dd>{country?.abiBrands?.map(b=>b.brand).join(', ')??'Not available'}</dd></div></dl>
    {onOpen&&<button className="text-card" onClick={onOpen}><span>Open full country report</span></button>}
  </div>
}
