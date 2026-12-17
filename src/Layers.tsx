import continents from './continents.json'
import { rankColours, type Continent, type Zones } from './revenueZones'
import { latest, series, fmt, formatPoint, rankPeriod, BREWER_NAMES, type Companies, type LibCountry, type Library } from './Library'

export type MapLayer = { title:string; fills:Map<string,string>; tips:Map<string,string>; legend:Array<[string,string]>; note:string }
export type LayerMode = 'trend'|'brand'|'company'|'revenue'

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

function lastYear(country:LibCountry|undefined) {
  const list=(country?.points.filter(p=>p.i==='beer_volume_hl'&&p.s==='BOE26')??[])
  const end=list.find(p=>p.y==='2025'), start=list.find(p=>p.y==='2024')
  if(end&&start)return {value:(Number(end.v)/Number(start.v)-1)*100,from:'2024',to:'2025'}
  return country?.kirinGrowth===undefined?null:{value:country.kirinGrowth,from:'2023',to:'2024'}
}

// Reported litres per inhabitant first; otherwise the WHO-based estimate per adult.
export function litres(country:LibCountry|undefined) {
  const newest=(id:string)=>[...(country?.points.filter(p=>p.i===id)??[])].sort((a,b)=>Number(b.y)-Number(a.y))[0]
  const reported=newest('beer_volume_per_capita_liters'), point=reported??newest('beer_litres_per_adult_est')
  return point?{value:Number(point.v),from:point.y,to:reported?'reported':'estimate'}:null
}

type Trend = { id:string; name:string; definition:string; kind:'change'|'share'|'level'; get:(c:LibCountry|undefined)=>{value:number;from:string;to:string}|null }
export const TRENDS:Trend[]=[
  {id:'production',name:'Beer production · 2023 to 2024',definition:'Change in beer output between 2023 and 2024 (BarthHaas, some figures are publisher estimates).',kind:'change',get:c=>change(c,'beer_production_hl_barthhaas')},
  {id:'consumption-yoy',name:'Beer volume growth · last year',definition:'Change in beer consumed over the latest year: 2024 to 2025 for Europe (Brewers of Europe), 2023 to 2024 for large markets elsewhere (Kirin).',kind:'change',get:c=>lastYear(c)},
  {id:'consumption',name:'Beer volume · long term',definition:'Change in beer consumed between the first and last year available. Periods differ: check the years for each country.',kind:'change',get:c=>change(c,'beer_volume_hl')},
  {id:'litres',name:'Beer per capita · litres',definition:'Latest litres of beer per person. Reported figures (per inhabitant) where published; elsewhere an estimate per adult from WHO data, assuming 5% strength. The two bases differ.',kind:'level',get:c=>litres(c)},
  {id:'per-capita',name:'Beer per capita · change over time',definition:'Change in litres of beer per person between the first and last year available. Periods differ by country, and the report does not explain its per capita method, and some values differ from volume divided by population.',kind:'change',get:c=>change(c,'beer_volume_per_capita_liters')},
  {id:'hops',name:'Hop crop · 2023 to 2024',definition:'Change in hop production in tonnes (BarthHaas). Only hop-growing countries are covered.',kind:'change',get:c=>c?.hops&&c.hops.production2023?{value:(c.hops.production2024/c.hops.production2023-1)*100,from:'2023',to:'2024'}:null},
  {id:'drinking',name:'Beer drinking per adult · 2019 to 2022',definition:'Change in litres of pure alcohol drunk as beer per person aged 15+ (WHO, recorded consumption). 2022 is the latest year in this series.',kind:'change',get:c=>change(c,'beer_alcohol_per_adult_liters')},
  {id:'alcohol-free',name:'Alcohol-free beer share',definition:'Share of alcohol-free beer in beer consumption. Only a few countries are published, from different sources and years, so compare with care.',kind:'share',get:c=>c?.alcoholFree?{value:c.alcoholFree.share,from:c.alcoholFree.source,to:c.alcoholFree.label}:null}
]

const SCALE:Array<[number,string,string]>=[[-5,'#b0493c','Down more than 5%'],[-1,'#c98a6a','Down 1 to 5%'],[1,'#8a8f86','Stable (±1%)'],[5,'#7fa877','Up 1 to 5%'],[Infinity,'#3f8a55','Up more than 5%']]
const colour=(v:number)=>SCALE.find(([max])=>v<=max)![1]
const LEVEL:Array<[number,string,string]>=[[10,'#3f5660','Under 10 L'],[25,'#6d5a3c','10 to 25 L'],[50,'#9a7440','25 to 50 L'],[75,'#c8923f','50 to 75 L'],[Infinity,'#f0b654','Over 75 L']]
const SHARE:Array<[number,string,string]>=[[3,'#56707a','Under 3%'],[10,'#b9833f','3 to 10%'],[Infinity,'#e8a84a','Over 10%']]

export function trendLayer(library:Library,id:string):MapLayer {
  const trend=TRENDS.find(t=>t.id===id)??TRENDS[0]
  const fills=new Map<string,string>(), tips=new Map<string,string>()
  entries(library).forEach(([key,country])=>{
    const r=trend.get(country)
    if(!r)return
    fills.set(key,trend.kind==='share'?SHARE.find(([max])=>r.value<=max)![1]:trend.kind==='level'?LEVEL.find(([max])=>r.value<=max)![1]:colour(r.value))
    tips.set(key,trend.kind==='share'?`${r.to} (${r.from})`:trend.kind==='level'?(r.to==='estimate'?`≈ ${Math.round(r.value)} L per adult (estimate, ${r.from})`:`${r.value} L (${r.from})`):`${signed(r.value)} (${r.from} → ${r.to})`)
  })
  return {title:trend.name,fills,tips,legend:(trend.kind==='share'?SHARE:trend.kind==='level'?LEVEL:SCALE).map(([,c,t])=>[c,t]),note:`${fills.size} countries with data`}
}

const brandKey=(name:string)=>name.replace(/ \(Mexico\)$/,'').replace(/^Corona Extra$/,'Corona')
export function brandNames(library:Library,listed:string[]) {
  return [...new Set([...library.brands.map(b=>b.brand),...listed.map(brandKey)])].sort((a,b)=>a.localeCompare(b))
}

function presence(library:Library,keep:(b:Library['brands'][number])=>boolean) {
  const byCountry=new Map<string,Library['brands']>()
  library.brands.filter(keep).forEach(b=>{
    const key=library.countries[b.iso].mapId??b.iso
    byCountry.set(key,[...(byCountry.get(key)??[]),b])
  })
  return byCountry
}

export function brandLayer(library:Library,brand:string):MapLayer {
  const fills=new Map<string,string>(), tips=new Map<string,string>()
  presence(library,b=>b.brand===brand).forEach((list,key)=>{fills.set(key,'#d89945');tips.set(key,`${brand} (${list[0].source})`)})
  return {title:brand,fills,tips,legend:fills.size?[['#d89945','Brand listed for this country']]:[],note:fills.size?`${fills.size} countries · partial list, absence does not mean the brand is not sold`:'No country data for this brand'}
}

export function companyLayer(library:Library,company:string):MapLayer {
  const fills=new Map<string,string>(), tips=new Map<string,string>()
  presence(library,b=>b.company===company).forEach((list,key)=>{
    fills.set(key,list.length>=4?'#e8a84a':list.length>=2?'#b9833f':'#7d6037')
    tips.set(key,list.map(b=>b.brand).join(', '))
  })
  return {title:BREWER_NAMES[company],fills,tips,legend:fills.size?[['#7d6037','1 brand listed'],['#b9833f','2 or 3 brands'],['#e8a84a','4 brands or more']]:[],note:fills.size?`${fills.size} countries · partial, sourced list`:'No brands by country found for this company'}
}

// Every country takes the colour of its continent's rank.
export function revenueLayer(zones:Zones|null,library:Library,who:string):MapLayer {
  const fills=new Map<string,string>(), tips=new Map<string,string>()
  const title=`Revenue by continent · ${who} (estimate)`
  if(!zones)return {title,fills,tips,legend:[],note:'No regional revenue in the data'}
  const colours=rankColours(zones.shares)
  Object.entries(continents as Record<string,string>).forEach(([code,name])=>{
    const key=library.countries[code]?.mapId??code, share=zones.shares[name as Continent]
    fills.set(key,colours[name as Continent]);tips.set(key,`${name}: ${Math.round(share*100)}% of revenue (estimate)`)
  })
  const legend=Object.entries(zones.shares).filter(([,v])=>v>0.0005).sort((a,b)=>b[1]-a[1]).map(([name,v])=>[colours[name as Continent],`${name} ${Math.round(v*100)}%`] as [string,string])
  return {title,fills,tips,legend,note:'Colour of the continent, not of each country'}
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
    <dl className="lib-dl">{TRENDS.filter(t=>t.kind==='change').map(t=>{const r=t.get(country);return <div key={t.id}><dt>{t.name}</dt><dd>{r?<>{signed(r.value)} <small>{r.from} → {r.to}</small></>:'Not available'}</dd></div>})}
      <div><dt>Production</dt><dd>{production?`${formatPoint(production)} hl (${production.y})`:'Not available'}</dd></div>
      <div><dt>Beer share of alcohol</dt><dd>{share?`${share.v} (${share.y})`:'Not available'}</dd></div>
      <div><dt>Alcohol-free share</dt><dd>{country?.alcoholFree?<><a href={country.alcoholFree.url} target="_blank" rel="noreferrer">{country.alcoholFree.label}</a> <small>{country.alcoholFree.source}</small></>:'Not available'}</dd></div>
      <div><dt>Brands listed</dt><dd>{[...new Set(library.brands.filter(b=>library.countries[b.iso]===country).map(b=>b.brand))].join(', ')||'Not available'}</dd></div></dl>
    {onOpen&&<button className="text-card" onClick={onOpen}><span>Open full country report</span></button>}
  </div>
}
