import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { TRENDS } from './Layers'
import { BREWER_NAMES, fmt, latest, type Library } from './Library'
import { axis, tooltipStyle } from './valuationData'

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

// Countries where a brand, or the brands of one company, are listed.
export function PresenceInsights({library,brand,company}:{library:Library; brand?:string; company?:string}) {
  const rows=library.brands.filter(b=>brand?b.brand===brand:b.company===company)
  const codes=[...new Set(rows.map(b=>b.iso))]
  if(!codes.length)return null
  const production=codes.flatMap(code=>{
    const point=latest(library.countries[code],'beer_production_hl_barthhaas')
    return point?[{name:library.countries[code].name,value:Number(point.v),detail:`${fmt(Number(point.v))} hl (${point.y})`}]:[]
  }).sort((a,b)=>b.value-a.value)
  const perCountry=codes.map(code=>{const list=[...new Set(rows.filter(b=>b.iso===code).map(b=>b.brand))];return {name:library.countries[code].name,value:list.length,detail:list.join(', ')}}).sort((a,b)=>b.value-a.value)
  const owners=[...new Set(rows.map(b=>BREWER_NAMES[b.company]??b.company))]
  return <section className="map-insights">
    <Stats items={[['Countries listed',String(codes.length)],brand?['Owner in this list',owners.join(', ')]:['Brands listed',String(new Set(rows.map(b=>b.brand)).size)]]}/>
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
