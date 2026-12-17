import { useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BREWER_NAMES, type NewsItem } from './Library'
import { analyse, type Exposure } from './newsAnalysis'
import { Card, Table, axis, num, signed, tone as colour, tooltipStyle, useValuation, type Company, type Valuation } from './valuationData'
import { enterpriseValue } from './valuationMath'

const TONE={positive:'Sounds positive',negative:'Sounds negative',unclear:'No clear direction'}

export default function NewsAnalysisPage({item,onBack,onValuation}:{item:NewsItem; onBack:()=>void; onValuation:(id:string)=>void}) {
  const {data,failed}=useValuation()
  const reading=analyse(item.title)
  const [picked,setPicked]=useState<string|null>(null)
  const valued=data?reading.exposed.filter(e=>data.companies[e.id]):[]
  const current=picked??valued[0]?.id
  return <main className="report">
    <div className="breadcrumb"><button className="breadcrumb-link" onClick={onBack}>News</button> / <strong>Analysis</strong></div>
    <section className="content-card lib-block news-article"><div className="card-label">{item.source??item.publisher} · {(item.published??item.date??'').slice(0,10)}</div><h2>{item.title}</h2>
      <a href={item.url} target="_blank" rel="noreferrer">Read the full article ↗</a></section>
    <p className="lib-note">Automatic reading of the headline only, not of the article. It can be wrong or miss the point. Not investment advice.</p>
    <Card title="What it is about">
      <p><strong className={reading.tone==='positive'?'val-pos':reading.tone==='negative'?'val-neg':''}>{TONE[reading.tone]}</strong></p>
      {reading.themes.length?<dl className="lib-dl">{reading.themes.map(t=><div key={t.id}><dt>{t.name}</dt><dd>{t.means}<br/><small>Moves in the model: {t.lever}</small></dd></div>)}</dl>:<p>No theme recognised in this headline.</p>}
    </Card>
    <Card title="Listed brewers concerned">
      {reading.exposed.length?<Table wrap head={['Company','Link','What it can mean','Long/short pair']} rows={reading.exposed.map(e=>[BREWER_NAMES[e.id],e.why,meaning(e,reading.tone),pairEffect(data,e,reading.tone)])}/>
        :<p>No listed brewer identified. This headline does not change anything in the models as far as its title shows.</p>}
    </Card>
    {reading.exposed.length>0&&!data&&<p>{failed?'The valuation data could not load.':'Loading valuation…'}</p>}
    {data&&current&&<>
      {valued.length>1&&<div className="segmented-control val-tabs">{valued.map(e=><button key={e.id} className={e.id===current?'selected':''} onClick={()=>setPicked(e.id)}>{BREWER_NAMES[e.id]}</button>)}</div>}
      <Projection key={current} company={data.companies[current]} start={reading.tone==='positive'?.02:reading.tone==='negative'?-.02:0} onValuation={onValuation}/>
    </>}
    {data&&reading.exposed.length>0&&!valued.length&&<p>No DCF for these brewers, so no projection is shown.</p>}
  </main>
}

function meaning(e:Exposure,t:'positive'|'negative'|'unclear') {
  if(t==='unclear')return 'Effect unclear from the title: read the article.'
  const size=e.direct?'':' Probably small for any one company.'
  return (t==='positive'?'Could support sales, margin or confidence.':'Could weigh on sales, margin or confidence.')+size
}

function pairEffect(data:Valuation|null,e:Exposure,t:'positive'|'negative'|'unclear') {
  if(!data)return '–'
  const {long,short}=data.longShort.chosen
  if(e.id!==long&&e.id!==short)return 'Not in the pair'
  const side=e.id===long?'Long leg':'Short leg'
  if(t==='unclear')return side
  return `${side}: ${(t==='positive')===(e.id===long)?'would help the pair':'would hurt the pair'}`
}

// What the model value becomes if the news changed every future free cash flow by the chosen percentage.
function Projection({company:c,start,onValuation}:{company:Company; start:number; onValuation:(id:string)=>void}) {
  const [change,setChange]=useState(start)
  const [wacc,setWacc]=useState(0)
  const d=c.dcf, v=c.valuation
  const scale=(x:number)=>x*(1+change)
  const shocked={...d,units:d.units.map(u=>({...u,fcff:u.fcff.map(scale),terminalFcff:scale(u.terminalFcff)})),headOffice:{...d.headOffice,fcff:d.headOffice.fcff.map(scale)}}
  // Value of the changed cash flows, plus the model's distance between its value and its own cash flows.
  const value=v.value+(enterpriseValue(shocked,wacc)-enterpriseValue(d))*d.rollForwardFactor/d.sharesMillion/d.fxPerValueUnit
  const money=(x:number)=>`${num(x,2)} ${v.valuationCurrency}`
  const chart=c.history.filter(h=>h.type==='projected'&&h.fcff!==null).map(h=>({year:h.year,Model:h.fcff!,'With the news':Math.round(h.fcff!*(1+change))}))
  return <Card title={`Projection · ${c.name}`} note="This is a what-if: you choose how strong the effect is. It is not a forecast of the share price. The starting value of ±2% follows the tone of the title and has no other basis.">
    <label className="val-slider"><span>Effect on every future free cash flow: <strong>{signed(change)}</strong></span><input type="range" aria-label="Effect on free cash flow" min={-.1} max={.1} step={.005} value={change} onChange={e=>setChange(Number(e.target.value))}/></label>
    <label className="val-slider"><span>Extra risk (WACC): <strong>{wacc>0?'+':''}{(wacc*100).toFixed(2)} pt</strong></span><input type="range" aria-label="Extra risk" min={-.005} max={.01} step={.0025} value={wacc} onChange={e=>setWacc(Number(e.target.value))}/></label>
    <div className="metrics-grid val-metrics">{[['Share price used',money(v.price),''],['Model value',money(v.value),''],['Value with the news',money(value),colour(value-v.value)],['Change in value',signed(value/v.value-1),colour(value-v.value)]].map(([k,x,cls])=><div className="metric" key={k}><div className="metric-label">{k}</div><div className={`metric-value ${cls}`}>{x}</div></div>)}</div>
    <p>Against the price: {signed(v.value/v.price-1)} in the model, <strong className={colour(value/v.price-1)}>{signed(value/v.price-1)}</strong> with your assumption.</p>
    {chart.length>0&&<><div className="card-label">Free cash flow · {d.unit}</div><div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={chart}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="year" {...axis}/><YAxis {...axis} width={56} domain={['auto','auto']} tickFormatter={x=>Intl.NumberFormat('en',{notation:'compact'}).format(x)}/>
      <Tooltip contentStyle={tooltipStyle} formatter={x=>num(Number(x))}/><Legend wrapperStyle={{fontSize:12}}/><Line dataKey="Model" stroke="var(--muted)" dot={false} strokeWidth={2} isAnimationActive={false}/><Line dataKey="With the news" stroke="#dfa654" dot={false} strokeWidth={2} isAnimationActive={false}/></LineChart></ResponsiveContainer></div></>}
    <button className="val-link" onClick={()=>onValuation(c.id)}>Open the full valuation of {c.name} →</button>
  </Card>
}
