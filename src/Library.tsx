import { useEffect, useMemo, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { ArrowUpRight } from 'lucide-react'
import bundledNews from '../data/news.json'
import { analyse } from './newsAnalysis'

export type Point = { i:string; y:string; v:string; u?:string; s?:string; st?:string; n?:string }
type Hops = { acreage2023:number; production2023:number; alpha2023:number; acreage2024:number; production2024:number; alpha2024:number }
export type LibCountry = {
  name:string; mapId:string|null; points:Point[]; hops?:Hops
  kirinGrowth?:number
  alcoholFree?:{share:number; label:string; source:string; url:string}
  profile?:Record<string,string|number>
  abiBrands?:Array<{brand:string; year:number; source_url:string; verification_status:string}>
}
type LibSource = { name?:string; publisher?:string; url?:string; confidence?:string; status?:string; note?:string }
export type Library = {
  sources:Record<string,LibSource>
  countries:Record<string,LibCountry>
  brewers:Array<{rank:number; name:string; country:string; volumeMhl:number; sharePct:number}>
  news:Array<Record<string,string>>
  brands:Array<{company:string; iso:string; brand:string; source:string; url:string}>
  contradictions:Array<Record<string,string|number>>
  world:{productionHl:Record<string,number>; continents:Record<string,number[]>}
}
type Row = Record<string,string>
export type Companies = { entities:Record<string,Row[]>; sources:Record<string,Row> }

export const RANGE_LABELS=['0–20%','20–40%','40–60%','60–80%','80–100%']

const META:Record<string,[string,string]> = {
  beer_production_hl_barthhaas:['Beer production (BarthHaas)','hl'],
  beer_production_hl:['Beer production','hl'],
  beer_volume_hl:['Beer consumption volume','hl'],
  beer_volume_per_capita_liters:['Beer consumption per capita','litres per person'],
  beer_litres_per_adult_est:['Beer per adult · estimate','litres per person aged 15+'],
  beer_alcohol_per_adult_liters:['Beer drinking per adult (WHO)','litres of pure alcohol'],
  beer_servings_per_adult:['Beer servings per adult','servings per year'],
  beer_share_in_alcohol_consumption_pct:['Beer share of alcohol consumed','% of total alcohol'],
  beer_share_of_alcohol_range:['Beer share of alcohol (range)','of pure alcohol'],
  alcohol_consumption_per_adult_liters:['Alcohol consumption per adult (source file)','litres of pure alcohol'],
  beer_market_cagr_6y_pct_2019_2025:['Beer volume growth 2019–2025','% per year'],
  beer_market_cagr_5y_pct:['Beer volume growth 2020–2025 (Covid base year)','% per year'],
  beer_excise_eur_per_hectoliter:['Beer excise','EUR/hl at 5% vol'],
  vat_pct:['VAT','%'],
  domestic_breweries_count:['Breweries','count'],
  market_leader:['Market leader',''],
  abi_market_share_pct:['AB InBev market share','%'],
  abi_active_in_country:['AB InBev active',''],
  abi_brands:['AB InBev brands',''],
  abi_licenses:['AB InBev licences',''],
  abi_acquisitions:['AB InBev acquisitions',''],
  population:['Population','people'],
  median_age:['Median age','years'],
  gdp_usd:['GDP','USD'],
  gdp_per_capita_usd:['GDP per capita','USD'],
  inflation_pct:['Inflation','%'],
}
const MAP_INDICATORS=['beer_production_hl_barthhaas','beer_volume_hl','beer_volume_per_capita_liters','beer_production_hl','beer_share_of_alcohol_range','beer_share_in_alcohol_consumption_pct','beer_servings_per_adult','beer_excise_eur_per_hectoliter','beer_market_cagr_6y_pct_2019_2025','domestic_breweries_count']

export const label=(id:string)=>META[id]?.[0]??id.replace(/_/g,' ')
export const fmt=(value:number|string)=>{
  const n=Number(value)
  if(value===''||Number.isNaN(n))return String(value)
  return n.toLocaleString('en-GB',{maximumFractionDigits:2})
}
export function formatPoint(point:Point) {
  if(point.v==='true')return 'Yes'
  if(point.i==='beer_share_of_alcohol_range'||Number.isNaN(Number(point.v)))return point.v
  return fmt(point.v)
}
const statusText=(s?:string)=>s??'Reported'
const years=(y:string)=>Number(y.slice(-4))

// Series of one indicator for one country: one value per year, the first source wins.
export function series(country:LibCountry|undefined,id:string) {
  const byYear=new Map<string,Point>()
  country?.points.filter(p=>p.i===id).forEach(p=>{if(!byYear.has(p.y))byYear.set(p.y,p)})
  return [...byYear.values()].sort((a,b)=>years(a.y)-years(b.y))
}
export const latest=(country:LibCountry|undefined,id:string)=>series(country,id).at(-1)

export function libraryIndicators(library:Library) {
  const definitions=MAP_INDICATORS.map(id=>({
    id,label:label(id),category:'Beer market',unit:META[id][1],beerSpecific:true,worldBankCode:null,
    description:id==='beer_share_of_alcohol_range'?'Ranges read from the Our World in Data map for 2019 (WHO data). Exact values are not available from that map.':'Compiled from the sources listed on each country page. Methods and years can differ between countries.',
    publisher:id==='beer_production_hl_barthhaas'?'BarthHaas Report 2024/2025':id==='beer_share_of_alcohol_range'?'Our World in Data (WHO)':null,
    sourceUrl:id==='beer_share_of_alcohol_range'?library.sources.OWID.url??null:id==='beer_production_hl_barthhaas'?library.sources.BHPDF.url??null:null
  }))
  const data=Object.fromEntries(MAP_INDICATORS.map(id=>{
    const observations=Object.entries(library.countries).flatMap(([code,country])=>series(country,id).map(point=>({
      countryId:country.mapId??code,countryCode:code,countryName:country.name,year:years(point.y),
      value:id==='beer_share_of_alcohol_range'?RANGE_LABELS.indexOf(point.v)+1:Number(point.v),observationStatus:point.st??null
    }))).filter(o=>Number.isFinite(o.value))
    if(id==='beer_production_hl_barthhaas')Object.entries(library.world.productionHl).forEach(([year,value])=>observations.push({countryId:null as unknown as string,countryCode:'WLD',countryName:'World',year:Number(year),value,observationStatus:null}))
    return [id,{worldBankCode:'',sourceUrl:'',retrievedAt:'2026-12-16',observations}]
  }))
  return {definitions,data}
}

function SourceLink({library,id}:{library:Library;id?:string}) {
  const source=id?library.sources[id]:undefined
  if(!source)return <span>{id??'Not stated'}</span>
  const text=source.name??source.publisher??id
  return source.url?.startsWith('http')?<a href={source.url} target="_blank" rel="noreferrer">{text} <ArrowUpRight size={11}/></a>:<span>{text}</span>
}

const PROFILE_FIELDS:Array<[string,string]>=[
  ['legal_drinking_age','Legal drinking age'],['minimum_purchase_age','Minimum purchase age'],['minimum_price_rule','Minimum price rule'],
  ['advertising_restrictions','Advertising rules'],['sponsorship_restrictions','Sponsorship rules'],['sales_time_restrictions','Sales hours'],
  ['retail_sales_restrictions','Retail restrictions'],['public_place_restrictions','Public places'],['alcohol_label_requirements','Labelling'],
  ['alcohol_free_share_pct','Alcohol-free share (%)'],['premium_beer_share_pct','Premium share (%)'],['craft_beer_share_pct','Craft share (%)'],
  ['on_trade_share_pct','On-trade share (%)'],['off_trade_share_pct','Off-trade share (%)'],['market_leader','Market leader'],['second_player','Second player'],['third_player','Third player']
]

export function CountryData({library,name,breweryFile}:{library:Library;name:string;breweryFile:Record<string,Array<Array<string|null>>>|null}) {
  const entry=Object.entries(library.countries).find(([,c])=>c.name===name)
  const [code,country]=entry??['',undefined]
  const [chartId,setChartId]=useState('beer_production_hl')
  const [query,setQuery]=useState('')
  const ids=useMemo(()=>[...new Set(country?.points.map(p=>p.i)??[])].sort((a,b)=>Object.keys(META).indexOf(a)-Object.keys(META).indexOf(b)),[country])
  if(!country)return <section className="content-card lib-block"><div className="card-label">Beer data</div><p>Not available: none of the source documents covers this territory.</p></section>
  const charts=ids.filter(id=>id!=='beer_share_of_alcohol_range'&&series(country,id).filter(p=>Number.isFinite(Number(p.v))).length>1)
  const active=charts.includes(chartId)?chartId:charts[0]
  const profile=PROFILE_FIELDS.filter(([key])=>country.profile?.[key]!==undefined)
  const breweries=breweryFile?.[code]??[]
  const matches=breweries.filter(b=>`${b[0]} ${b[1]??''}`.toLowerCase().includes(query.toLowerCase()))
  const conflicts=library.contradictions.filter(c=>c.country_id===code)
  return <>
    <section className="content-card lib-block"><div className="card-label">All beer and market data · {ids.length} indicators</div>
      <div className="lib-scroll"><table className="lib-table"><thead><tr><th>Indicator</th><th>Latest value</th><th>Unit</th><th>Year</th><th>Status</th><th>Source</th></tr></thead>
        <tbody>{ids.map(id=>{const p=latest(country,id)!;return <tr key={id}><td>{label(id)}{p.n&&<small>{p.n}</small>}</td><td className="num">{formatPoint(p)}</td><td>{META[id]?.[1]??p.u}</td><td>{p.y}</td><td>{statusText(p.st)}</td><td><SourceLink library={library} id={p.s}/></td></tr>})}</tbody></table></div>
    </section>
    {active&&<section className="content-card lib-block"><div className="card-heading"><div><div className="card-label">History</div></div><select aria-label="History indicator" value={active} onChange={e=>setChartId(e.target.value)}>{charts.map(id=><option key={id} value={id}>{label(id)}</option>)}</select></div>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={series(country,active).map(p=>({year:p.y,value:Number(p.v)}))} margin={{top:8,right:18,bottom:0,left:30}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="year" stroke="var(--muted)" tickLine={false}/><YAxis stroke="var(--muted)" tickLine={false} width={70} tickFormatter={v=>Intl.NumberFormat('en',{notation:'compact'}).format(v)}/><Tooltip formatter={v=>fmt(Number(v))} contentStyle={{background:'var(--panel)',border:'1px solid var(--border)',borderRadius:8}}/><Line dataKey="value" name={label(active)} stroke="#dfa654" strokeWidth={2.5}/></LineChart></ResponsiveContainer></div>
      <p className="lib-note">Years are not evenly spaced and sources can change between points.</p>
    </section>}
    <section className="country-analysis-grid">
      <article className="content-card"><div className="card-label">Regulation &amp; market structure</div>{profile.length?<dl className="lib-dl">{profile.map(([key,text])=><div key={key}><dt>{text}</dt><dd>{String(country.profile![key])}</dd></div>)}</dl>:<p>Not available.</p>}
        {country.profile?.regulation_source_url&&<a href={String(country.profile.regulation_source_url)} target="_blank" rel="noreferrer">{String(country.profile.regulation_source??'Source')}</a>}</article>
      <article className="content-card"><div className="card-label">Brands linked to this country</div>{(()=>{const list=library.brands.filter(x=>x.iso===code&&x.company!=='ambev'&&x.company!=='bud_apac');return list.length?<><dl className="lib-dl">{[...new Set(list.map(x=>x.company))].map(company=><div key={company}><dt>{BREWER_NAMES[company]}</dt><dd>{list.filter(x=>x.company===company).map((x,i)=><span key={x.brand}>{i>0&&' · '}{x.url?<a href={x.url} target="_blank" rel="noreferrer" title={x.source}>{x.brand}</a>:x.brand}</span>)}</dd></div>)}</dl><p className="lib-note">Partial list. Each name links to its source; some are encyclopaedia or press pages.</p></>:<p>Not available.</p>})()}
        {country.hops&&<><div className="card-label">Hops (BarthHaas)</div><dl className="lib-dl"><div><dt>Acreage 2023 → 2024</dt><dd>{fmt(country.hops.acreage2023)} → {fmt(country.hops.acreage2024)} ha</dd></div><div><dt>Crop 2023 → 2024</dt><dd>{fmt(country.hops.production2023)} → {fmt(country.hops.production2024)} t</dd></div><div><dt>Alpha acid 2023 → 2024</dt><dd>{fmt(country.hops.alpha2023)} → {fmt(country.hops.alpha2024)} t</dd></div></dl></>}</article>
    </section>
    <section className="content-card lib-block"><div className="card-label">Breweries listed by Open Brewery DB · {breweryFile?fmt(breweries.length):'loading…'}</div>
      {breweries.length?<><input className="lib-input" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search a brewery or city"/><ul className="lib-list">{matches.slice(0,60).map((b,i)=><li key={i}><strong>{b[0]}</strong><span>{[b[1],b[2]].filter(Boolean).join(' · ')}</span></li>)}</ul>{matches.length>60&&<p className="lib-note">Showing 60 of {fmt(matches.length)}. Search to narrow.</p>}<p className="lib-note">Open, community-maintained list: it is incomplete and entries are not verified.</p></>:breweryFile&&<p>Not available.</p>}
    </section>
    {conflicts.length>0&&<section className="content-card lib-block"><div className="card-label">Where sources disagree</div><div className="lib-scroll"><table className="lib-table"><thead><tr><th>Indicator</th><th>Year</th><th>Source A</th><th>Source B</th><th>Kept and why</th></tr></thead><tbody>{conflicts.map((c,i)=><tr key={i}><td>{label(String(c.indicator))}</td><td>{c.year}</td><td>{fmt(c.value_a)}<small>{c.source_a}</small></td><td>{fmt(c.value_b)}<small>{c.source_b}</small></td><td>{fmt(c.preferred_value??'')}<small>{c.selection_reason}</small></td></tr>)}</tbody></table></div></section>}
  </>
}

export function CompareTable({library,names}:{library:Library;names:string[]}) {
  const countries=names.map(n=>Object.values(library.countries).find(c=>c.name===n))
  const ids=Object.keys(META).filter(id=>countries.some(c=>latest(c,id)))
  return <section className="content-card lib-block"><div className="card-label">All indicators · latest available year</div><div className="lib-scroll"><table className="lib-table"><thead><tr><th>Indicator</th>{names.map((n,i)=><th key={i}>{n}</th>)}</tr></thead><tbody>{ids.map(id=><tr key={id}><td>{label(id)}<small>{META[id][1]}</small></td>{countries.map((c,i)=>{const p=latest(c,id);return <td key={i} className="num">{p?<>{formatPoint(p)}<small>{p.y} · {p.s}</small></>:'Not available'}</td>})}</tr>)}</tbody></table></div></section>
}

const METRICS:Array<[string,string]>=[['revenue','Revenue'],['organic_revenue_growth','Organic revenue growth'],['total_volume','Total volume'],['beer_volume','Beer volume'],['organic_volume_growth','Organic volume growth'],['ebitda','EBITDA'],['ebitda_margin','EBITDA margin'],['operating_profit','Operating profit'],['net_income_attributable','Net income'],['free_cash_flow','Free cash flow'],['net_debt','Net debt'],['net_debt_to_ebitda','Net debt / EBITDA'],['underlying_eps','Underlying EPS'],['dividend_per_share','Dividend per share'],['capex','Capex']]
export const BREWER_NAMES:Record<string,string>={abi:'AB InBev',ambev:'Ambev',asahi:'Asahi',boston_beer:'Boston Beer',bud_apac:'Budweiser APAC',carlsberg:'Carlsberg',constellation:'Constellation Brands',cr_beer:'China Resources Beer',heineken:'Heineken',kirin:'Kirin',molson_coors:'Molson Coors',royal_unibrew:'Royal Unibrew',tsingtao:'Tsingtao'}

// Most recent first: interim 2026 periods, then full years.
export const rankPeriod=(p:string)=>Number(p.match(/\d{4}/)?.[0]??0)*10+(p.startsWith('FY')?0:p.startsWith('Q')?1:2)

export function BrewerData({companies,library,extra}:{companies:Companies;library:Library;extra?:(id:string)=>React.ReactNode}) {
  const [id,setId]=useState('heineken')
  const rows=companies.entities[id]??[]
  const periods=[...new Set(rows.filter(r=>METRICS.some(m=>m[0]===r.metric)).map(r=>r.period))].sort((a,b)=>rankPeriod(b)-rankPeriod(a))
  const cell=(metric:string,period:string)=>rows.filter(r=>r.metric===metric&&r.period===period)
  const facts=rows.filter(r=>['ticker','exchange','listing_currency','headquarters','controlling_shareholders','fiscal_year_end'].includes(r.metric))
  const segments=Object.keys(companies.entities).filter(k=>k.startsWith(`${id}:`))
  const used=[...new Set([id,...segments].flatMap(k=>companies.entities[k]??[]).map(r=>r.source_id))]
  const table=(list:Row[],first:string)=><div className="lib-scroll"><table className="lib-table"><thead><tr><th>{first}</th><th>Period</th><th>Value</th><th>Unit</th><th>Basis</th><th>Status</th></tr></thead><tbody>{list.map((r,i)=><tr key={i}><td>{r.entity_id.split(':')[1]?.replace(/_/g,' ')??''} {r.metric.replace(/_/g,' ')}</td><td>{r.period}</td><td className="num">{r.status==='N/A'||r.value===''?'Not available':fmt(r.value)}</td><td>{r.unit}</td><td>{r.basis}</td><td>{r.status}</td></tr>)}</tbody></table></div>
  return <>
    <section className="content-card lib-block"><div className="card-heading"><div><div className="card-label">13 listed brewers · published results</div></div><select aria-label="Brewer" value={id} onChange={e=>setId(e.target.value)}>{Object.entries(BREWER_NAMES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
      <dl className="lib-dl">{facts.map((r,i)=><div key={i}><dt>{r.metric.replace(/_/g,' ')}</dt><dd>{r.value}</dd></div>)}</dl>
      <div className="lib-scroll"><table className="lib-table"><thead><tr><th>Metric</th>{periods.map(p=><th key={p}>{p}</th>)}</tr></thead><tbody>{METRICS.filter(([m])=>periods.some(p=>cell(m,p).length)).map(([m,text])=><tr key={m}><td>{text}</td>{periods.map(p=><td key={p} className="num">{cell(m,p).map((r,i)=><span key={i} className="lib-value">{r.status==='N/A'||r.value===''?'n/a':fmt(r.value)}{r.status!=='N/A'&&r.value!==''&&<small>{r.unit.replace(/_/g,' ')}{r.basis?` · ${r.basis}`:''}{r.status!=='Reported'?` · ${r.status}`:''}</small>}</span>)}</td>)}</tr>)}</tbody></table></div>
      <p className="lib-note">Currencies and fiscal years differ between brewers. Do not add AB InBev, Ambev and Budweiser APAC: AB InBev already consolidates both.</p>
      {segments.length>0&&<details><summary>Segments and regions</summary>{table(segments.flatMap(k=>companies.entities[k]),'Segment')}</details>}
      <details><summary>Sources</summary><ul className="lib-list">{used.map(s=>{const src=companies.sources[s];return <li key={s}>{src?<><a href={src.url} target="_blank" rel="noreferrer">{src.title}</a><span>{src.publisher} · {src.published}</span></>:s}</li>})}</ul></details>
    </section>
    {extra?.(id)}
    <section className="content-card lib-block"><div className="card-label">Top 40 brewing groups by beer output, 2024 (BarthHaas)</div><div className="lib-scroll"><table className="lib-table"><thead><tr><th>Rank</th><th>Group</th><th>Country</th><th>Output (million hl)</th><th>World share</th></tr></thead><tbody>{library.brewers.map(b=><tr key={b.name}><td>{b.rank}</td><td>{b.name}</td><td>{b.country}</td><td className="num">{fmt(b.volumeMhl)}</td><td className="num">{b.sharePct}%</td></tr>)}</tbody></table></div></section>
  </>
}

export type NewsItem = { title:string; url:string; source?:string; publisher?:string; published?:string; date?:string }
export function NewsPage({library,onAnalyse}:{library:Library;onAnalyse:(item:NewsItem)=>void}) {
  const [items,setItems]=useState<NewsItem[]>(bundledNews.items as NewsItem[])
  // The news workflow commits without redeploying the site, so read the newest file from the repository.
  useEffect(()=>{
    fetch('https://raw.githubusercontent.com/1234hugostial/beer-terminal/main/data/news.json').then(r=>r.ok?r.json():null).then(d=>{if(d?.items?.length)setItems(d.items)}).catch(()=>{})
  },[])
  const [query,setQuery]=useState('')
  const shown=items.filter(i=>`${i.title} ${i.source??i.publisher??''}`.toLowerCase().includes(query.toLowerCase()))
  return <main className="report">
    <section className="report-header"><div><div className="eyebrow">Sector news</div><h1>News</h1><p>Headlines collected automatically every six hours. They are not fact-checked.</p></div></section>
    <section className="content-card lib-block"><div className="card-label">Key reports</div><ul className="lib-list">{library.news.map((n,i)=><li key={i}><a href={n.article_url} target="_blank" rel="noreferrer">{n.title}</a><span>{n.publisher} · {n.publication_date} · {n.claim_verification_status}</span><span>{n.summary}</span></li>)}</ul></section>
    <section className="content-card lib-block"><div className="card-label">Latest headlines · {shown.length}</div><p className="lib-note">Click a headline for its analysis.</p><input className="lib-input" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Filter headlines"/><ul className="lib-list">{shown.slice(0,100).map(i=><li key={i.url}><button className="val-link news-title" onClick={()=>onAnalyse(i)}>{i.title}</button>{analyse(i.title).exposed.some(e=>e.direct)&&<em className="news-tag">{analyse(i.title).exposed.map(e=>BREWER_NAMES[e.id]).join(', ')}</em>}<span>{i.source??i.publisher} · {(i.published??i.date??'').slice(0,10)}</span></li>)}</ul></section>
  </main>
}
