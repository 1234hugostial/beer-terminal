import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { TRENDS } from './Layers'
import { BREWER_NAMES, fmt, latest, type Companies, type Library } from './Library'
import brandList from '../public/data/brands.json'
import { CONTINENTS, rankColours, type Zones } from './revenueZones'
import { Table, axis, tooltipStyle } from './valuationData'

type Item = { name:string; value:number; detail:string }
const round=(v:number)=>Math.round(v*10)/10
const median=(values:number[])=>{const s=[...values].sort((a,b)=>a-b), m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2}

function Stats({items}:{items:[string,string][]}) {
  return <div className="insight-stats">{items.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
}

function Bars({title,items,unit}:{title:string; items:Item[]; unit:string}) {
  if(!items.length)return null
  return <div className="insight-chart"><div className="card-label">{title}</div>
    <div style={{height:items.length*24+30}}><ResponsiveContainer width="100%" height="100%"><BarChart data={items} layout="vertical" margin={{left:0,right:12,top:0,bottom:0}}>
      <CartesianGrid stroke="var(--line)" horizontal={false}/><XAxis type="number" {...axis} tickFormatter={v=>Intl.NumberFormat('en',{notation:'compact'}).format(v)}/>
      <YAxis type="category" dataKey="name" {...axis} width={120} interval={0} tickFormatter={(n:string)=>n.length>18?`${n.slice(0,17)}…`:n} tick={{fontSize:10,fill:'var(--muted)',width:200}}/>
      <Tooltip contentStyle={tooltipStyle} formatter={(_v,_n,p)=>[p.payload.detail,unit]}/>
      <Bar dataKey="value" isAnimationActive={false}>{items.map(i=><Cell key={i.name} fill={i.value<0?'#c77f72':unit==='Change'?'#73a88b':'#dfa654'}/>)}</Bar></BarChart></ResponsiveContainer></div></div>
}

export function TrendInsights({library,id}:{library:Library; id:string}) {
  const trend=TRENDS.find(t=>t.id===id)??TRENDS[0]
  const change=trend.kind==='change'
  const items=Object.values(library.countries).flatMap(c=>{
    const r=trend.get(c)
    if(!r)return []
    const estimate=trend.kind==='level'&&r.to==='estimate'
    const detail=change?`${r.value>0?'+':''}${fmt(round(r.value))}% (${r.from} → ${r.to})`:trend.kind==='share'?`${r.to} (${r.from})`:`${estimate?'≈ ':''}${fmt(round(r.value))} L (${r.from}${estimate?', estimate':''})`
    return [{name:estimate?`${c.name} *`:c.name,value:round(r.value),detail}]
  }).sort((a,b)=>b.value-a.value)
  if(!items.length)return null
  const middle=round(median(items.map(i=>i.value))), unit=change?'%':trend.kind==='share'?'%':' L'
  const up=items.filter(i=>i.value>1), down=items.filter(i=>i.value<-1)
  return <section className="map-insights">
    <p>{trend.definition}</p>
    <Stats items={[['Countries with data',String(items.length)],['Median',`${change&&middle>0?'+':''}${fmt(middle)}${unit}`],
      ...(change?[['Up more than 1%',String(up.length)],['Down more than 1%',String(down.length)]]:[['Highest',`${fmt(items[0].value)}${unit}`],['Lowest',`${fmt(items[items.length-1].value)}${unit}`]]) as [string,string][]]}/>
    <div className="insight-grid">
      <Bars title={change?'Strongest growth':'Highest'} items={(change?up:items).slice(0,8)} unit={change?'Change':trend.kind==='share'?'Share':'Per person'}/>
      {change&&<Bars title="Sharpest decline" items={down.slice(-8).reverse()} unit="Change"/>}
    </div>
    {trend.kind==='level'&&<small>* Estimate per adult; other figures are reported per inhabitant. The two bases differ.</small>}
    {change&&<small>Large percentages often come from very small markets.</small>}
  </section>
}

// Regional volume of a brand, only where the group itself publishes it.
const BRAND_VOLUME:Record<string,{regions:[string,number,number][]; source:string; url:string}>={
  Heineken:{regions:[['Asia Pacific',14.1,16.8],['Americas',25.3,24.3],['Europe',16.0,15.7],['Africa & Middle East',5.6,5.9]],
    source:'HEINEKEN N.V. full year 2025 results',url:'https://www.theheinekencompany.com/sites/heineken-corp/files/2026-02/heineken-nv-2025-full-year-results.pdf'}
}
const PARENT:Record<string,string>={ambev:'abi',bud_apac:'abi'}
const WITH_DCF=['abi','heineken','carlsberg','asahi','kirin','constellation','molson_coors','royal_unibrew','cr_beer']
// Segments that repeat another segment, or are reported in another currency, are left out.
const OVERLAP=['ambev:brazil_beer','ambev:brazil_nab','asahi:oceania','kirin:kirin_brewery','kirin:lion','kirin:new_belgium_us_craft']
const REGION_NAMES:Record<string,string>={africa_middle_east:'Africa & Middle East',asia_pacific:'Asia Pacific',north_america:'North America',middle_americas:'Middle Americas',south_america:'South America',wine_spirits:'Wine & spirits',japan_east_asia:'Japan & East Asia',emea:'EMEA',cac:'Central America & Caribbean',las:'Latin America South',ceei:'Central & Eastern Europe, India',emea_apac:'EMEA & APAC',hk_macau_overseas:'Hong Kong, Macau, overseas'}
const regionName=(key:string)=>REGION_NAMES[key]??(key.charAt(0).toUpperCase()+key.slice(1)).replace(/_/g,' ')

function Shares({rows,unit}:{rows:{name:string; value:number; extra?:string}[]; unit:string}) {
  const total=rows.reduce((sum,r)=>sum+r.value,0)
  return <div className="share-rows">{[...rows].sort((a,b)=>b.value-a.value).map(r=><div key={r.name}><span>{r.name}</span><i><b style={{width:`${r.value/total*100}%`}}/></i>
    <strong>{Math.round(r.value/total*100)}%</strong><small>{fmt(r.value)} {unit}{r.extra?` · ${r.extra}`:''}</small></div>)}</div>
}

function Group({id,library,companies,brand,onValuation}:{id:string; library:Library; companies:Companies; brand:string; onValuation:(id:string)=>void}) {
  const segments=Object.entries(companies.entities).flatMap(([key,rows])=>{
    const [company,region]=key.split(':')
    if(company!==id||!region||OVERLAP.includes(key))return []
    const r=rows.find(x=>x.metric==='revenue'&&x.period==='FY2025'&&x.value!=='')
    return r?[{name:regionName(region),value:Number(r.value),unit:(r.unit??'').replace('_bn',' billion').replace('_m',' million')}]:[]
  })
  const family=[id,...Object.keys(PARENT).filter(k=>PARENT[k]===id)]
  const others=[...new Set(library.brands.filter(b=>family.includes(b.company)&&b.brand!==brand).map(b=>b.brand))].sort()
  const where=[...new Set(library.brands.filter(b=>family.includes(b.company)&&b.brand===brand).map(b=>library.countries[b.iso].name))].sort()
  return <div className="group-card">
    <div className="card-label">{brand} belongs to</div><h3>{BREWER_NAMES[id]??id}</h3>
    {where.length>0&&<p>Sells {brand} (per this list) in: {where.join(', ')}.</p>}
    {others.length>0&&<p>Other brands of the group in this list: {others.slice(0,14).join(', ')}{others.length>14?` and ${others.length-14} more`:''}.</p>}
    {WITH_DCF.includes(id)&&<button className="val-link" onClick={()=>onValuation(id)}>See the valuation of {BREWER_NAMES[id]} →</button>}
    <div className="card-label">Where the group’s revenue comes from · FY2025</div>
    {segments.length?<><Shares rows={segments} unit={segments[0].unit}/><small>All brands of the group together, not {brand} alone. Shares of the reported segments.</small></>:<p>No regional revenue in the data.</p>}
  </div>
}

function BrandProfile({library,companies,brand,onValuation}:{library:Library; companies:Companies; brand:string; onValuation:(id:string)=>void}) {
  const owners=[...new Set(library.brands.filter(b=>b.brand===brand).map(b=>PARENT[b.company]??b.company))]
  // The group with the most countries comes first.
  const countries=(id:string)=>library.brands.filter(b=>b.brand===brand&&(PARENT[b.company]??b.company)===id).length
  owners.sort((a,b)=>countries(b)-countries(a))
  // Brands without any country row come from the AB InBev portfolio page.
  if(!owners.length&&brandList.some(b=>b.name===brand&&b.sourceId==='source_abi_brand_portfolio'))owners.push('abi')
  const volume=BRAND_VOLUME[brand]
  const total=volume?volume.regions.reduce((sum,r)=>sum+r[2],0):0
  return <>
    {owners.map(id=><Group key={id} id={id} library={library} companies={companies} brand={brand} onValuation={onValuation}/>)}
    {owners.length>1&&<small>More than one group is listed because the rights differ by country.</small>}
    <div className="group-card"><div className="card-label">Where {brand} itself is drunk · volume 2025</div>
      {volume?<><Shares rows={volume.regions.map(([name,before,now])=>({name,value:now,extra:`${now>before?'+':''}${Math.round((now/before-1)*100)}% vs 2024`}))} unit="million hl"/>
        <small>{fmt(Math.round(total*10)/10)} million hl in total. Source: <a href={volume.url} target="_blank" rel="noreferrer">{volume.source}</a>. Volume, not revenue.</small></>
        :<p>Not available: the data has no volume, revenue or market share for this brand on its own.</p>}
    </div>
  </>
}

export function ZoneInsights({zones,who}:{zones:Zones|null; who:string}) {
  if(!zones)return <section className="map-insights"><p>Not available: the data has no regional revenue for {who}.</p></section>
  const colours=rankColours(zones.shares)
  const order=[...CONTINENTS].sort((a,b)=>zones.shares[b]-zones.shares[a])
  const percent=(v:number)=>`${Math.round(v*100)}%`
  return <section className="map-insights">
    <div className="group-card"><div className="card-label">Best zone · largest share of revenue</div><h3 style={{color:colours[order[0]]}}>{order[0]} · {percent(zones.shares[order[0]])}</h3>
      <div className="share-rows">{order.map(c=><div key={c}><span>{c}</span><i><b style={{width:percent(zones.shares[c]),background:colours[c]}}/></i><strong>{percent(zones.shares[c])}</strong></div>)}</div>
      <p><strong>This is an estimate.</strong> {percent(zones.estimated)} of the revenue shown comes from mixed regions split between continents, or placed approximately.
        {zones.unplaced>0.0005&&` ${percent(zones.unplaced)} of total revenue cannot be placed and is left out.`} Antarctica has no beer sales in these reports.</p></div>
    <details><summary>How each reported region was placed</summary>
      <Table head={['Reported region','Share of revenue','Placed in']} rows={zones.regions.map(r=>[`${BREWER_NAMES[r.company]} · ${regionName(r.region)}`,percent(r.share),
        r.split?Object.entries(r.split).map(([c,w])=>w===1?c:`${c} ${percent(w!)}`).join(', ')+(r.approximate?' (approximation)':''):'Not placed'])}/>
      <small>Method: a region inside one continent goes there entirely. A mixed region is split by the 2024 beer production (BarthHaas) of the main countries listed for it. This is a proxy, not reported revenue.
        Sector total: ten groups, Ambev and Budweiser APAC not counted twice, Kirin beer businesses only, converted to euros at the rates of 16 December 2026.</small></details>
  </section>
}

// Countries where a brand, or the brands of one company, are listed.
export function PresenceInsights({library,companies,brand,company,onValuation}:{library:Library; companies?:Companies; brand?:string; company?:string; onValuation?:(id:string)=>void}) {
  const rows=library.brands.filter(b=>brand?b.brand===brand:b.company===company)
  const codes=[...new Set(rows.map(b=>b.iso))]
  const profile=brand&&companies&&onValuation?<BrandProfile library={library} companies={companies} brand={brand} onValuation={onValuation}/>:null
  if(!codes.length)return profile&&<section className="map-insights">{profile}</section>
  const production=codes.flatMap(code=>{
    const point=latest(library.countries[code],'beer_production_hl_barthhaas')
    return point?[{name:library.countries[code].name,value:Number(point.v),detail:`${fmt(Number(point.v))} hl (${point.y})`}]:[]
  }).sort((a,b)=>b.value-a.value)
  const perCountry=codes.map(code=>{const list=[...new Set(rows.filter(b=>b.iso===code).map(b=>b.brand))];return {name:library.countries[code].name,value:list.length,detail:list.join(', ')}}).sort((a,b)=>b.value-a.value)
  if(brand)return <section className="map-insights">{profile}
    <div className="card-label">Listed in {codes.length} {codes.length===1?'country':'countries'}</div>
    <p>{codes.map(code=>library.countries[code].name).sort().join(' · ')}</p>
    <small>Partial list: a missing country does not mean the brand is not sold there.</small>
  </section>
  return <section className="map-insights">
    <Stats items={[['Countries listed',String(codes.length)],['Brands listed',String(new Set(rows.map(b=>b.brand)).size)]]}/>
    <div className="insight-grid">
      {company&&<Bars title="Brands listed per country" items={perCountry.slice(0,8)} unit="Brands"/>}
      <Bars title="Beer production of these markets (all brewers)" items={production.slice(0,8)} unit="Production"/>
    </div>
    <p>{codes.map(code=>library.countries[code].name).sort().join(' · ')}</p>
    <small>Partial list: a missing country does not mean the brand is not sold there. Production is the whole country’s output, not this brand’s sales.</small>
  </section>
}

export function IndicatorInsights({items,unit,year,label}:{items:{name:string; value:number}[]; unit:string; year:number; label:string}) {
  if(!items.length)return null
  const sorted=items.map(i=>({...i,detail:`${i.value.toLocaleString('en-US',{maximumSignificantDigits:4})} ${unit} (${year})`})).sort((a,b)=>b.value-a.value)
  return <section className="map-insights"><div className="insight-grid">
    <Bars title={`Highest · ${label}`} items={sorted.slice(0,8)} unit="Value"/>
    <Bars title={`Lowest · ${label}`} items={sorted.slice(-8).reverse()} unit="Value"/>
  </div></section>
}
