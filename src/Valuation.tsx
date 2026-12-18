import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BREWER_NAMES } from './Library'
import { Badge, BASE, Card, DASH, Header, Table, Tabs, axis, num, pct, signed, tone, tooltipStyle, useValuation, type Company, type Valuation } from './valuationData'
import { lowestTerminalWacc, whatIfValue, type Unit } from './valuationMath'

const money=(c:Company,v:number)=>`${num(v,2)} ${c.valuation.valuationCurrency}`
const sorted=(data:Valuation)=>Object.values(data.companies).sort((a,b)=>b.valuation.final.upside-a.valuation.final.upside)

export default function ValuationPage({company,onOpen}:{company:string|null; onOpen:(id:string|null)=>void}) {
  const {data,failed}=useValuation()
  const [tab,setTab]=useState<'Overview'|'Our DCF'|'Market assumptions'|'Method & sources'>('Overview')
  if(!data)return <main className="report"><p>{failed?'The valuation data could not load.':'Loading valuation…'}</p></main>
  const selected=company?data.companies[company]:undefined
  if(selected)return <CompanySheet key={selected.id} data={data} company={selected} onBack={()=>onOpen(null)}/>
  return <main className="report">
    <Header data={data} eyebrow="Nine brewers · fourteen methods" title="Valuation"><div className="val-downloads">
      <a href={`${BASE}downloads/BeerTerminal_Valuation_Report.pdf`} download>Earlier report, v13 (PDF)</a>
      <a href={`${BASE}downloads/BeerTerminal_Valuation_Data.xlsx`} download>Earlier data, v13 (Excel)</a></div></Header>
    <Tabs value={tab} items={['Overview','Our DCF','Market assumptions','Method & sources'] as const} onChange={setTab}/>
    {tab==='Overview'&&<Overview data={data} onOpen={onOpen}/>}
    {tab==='Our DCF'&&<OurDcf data={data} onOpen={onOpen}/>}
    {tab==='Market assumptions'&&<Market data={data}/>}
    {tab==='Method & sources'&&<Method data={data}/>}
  </main>
}

function Overview({data,onOpen}:{data:Valuation; onOpen:(id:string)=>void}) {
  const list=sorted(data)
  return <>
    <Card title="Retained value per share · sorted by upside" note={data.valueRule}>
      <Table head={['Company','Price','Retained value (team DCF)','Upside','Analyst target vs price','Consensus DCF vs price','Market DCF vs price (ref.)',...data.families.map(f=>f.label),'Verdict']} rows={list.map(c=>{const v=c.valuation, f=v.final;return [
        <button className="val-link" onClick={()=>onOpen(c.id)}>{c.name}</button>, money(c,v.price), money(c,f.value), <span className={tone(f.upside)}>{signed(f.upside)}</span>,
        <span className={tone(f.dcfCompare.upsideTarget)}>{signed(f.dcfCompare.upsideTarget)}</span>, <span className={tone(f.dcfCompare.upsideConsensus)}>{signed(f.dcfCompare.upsideConsensus)}</span>, <span className={tone(f.dcfCompare.upsideMarket)}>{signed(f.dcfCompare.upsideMarket)}</span>,
        ...data.families.map(x=>num(f.families[x.id as keyof typeof f.families],2)), f.verdict]})}/>
      <p className="lib-note">No DCF: {data.withoutDcf.map(id=>BREWER_NAMES[id]).join(', ')}. No estimate is shown for them.</p>
    </Card>
    <Football companies={list} onOpen={onOpen}/>
  </>
}

// Spread of the 14 methods around the retained value. The axis stops at +150% so that one outlier does not flatten the rest.
function Football({companies,onOpen}:{companies:Company[]; onOpen:(id:string)=>void}) {
  const low=-.6, high=1.5
  const at=(v:number)=>`${(Math.min(high,Math.max(low,v))-low)/(high-low)*100}%`
  return <Card title="Football field · upside against the share price used" note="Bar: lowest to highest of the 14 methods, before limits. Dot: retained value. Vertical line: 0%. The axis stops at +150%; an arrow marks values beyond it.">
    <div className="val-field">{companies.map(c=>{const v=c.valuation, ups=v.final.methods.map(m=>m.value/v.price-1), min=Math.min(...ups), max=Math.max(...ups);return <div className="val-field-row" key={c.id}>
      <button className="val-link" onClick={()=>onOpen(c.id)}>{c.name}</button>
      <div className="val-track">
        {[-.5,.5,1].map(t=><i key={t} className="val-grid" style={{left:at(t)}}/>)}<i className="val-zero" style={{left:at(0)}}/>
        {min<0&&<b className="val-range neg" style={{left:at(min),right:`calc(100% - ${at(Math.min(0,max))})`}}/>}
        {max>0&&<b className="val-range pos" style={{left:at(Math.max(0,min)),right:`calc(100% - ${at(max)})`}}/>}
        <span className={`val-dot ${tone(v.final.upside)}`} style={{left:at(v.final.upside)}} title={`Retained ${signed(v.final.upside)}`}/>
      </div>
      <small>{signed(min,0)} to {signed(max,0)}{max>high&&' →'}</small>
    </div>})}
      <div className="val-field-row val-scale"><span/><div className="val-track">{[-.5,0,.5,1,1.5].map(t=><em key={t} style={{left:at(t)}}>{signed(t,0)}</em>)}</div><span/></div>
    </div>
  </Card>
}

function Market({data}:{data:Valuation}) {
  const m=data.market, names=m.scenarios.map(s=>s.name)
  return <>
    <Card title="Drivers by region"><Table head={['Region','Population p.a.','Alcohol-free share 2025','AF growth to 2030','AF growth after',...names.map(n=>`Drift: ${n}`)]}
      rows={m.drivers.map(d=>[d.region,signed(d.populationGrowth),pct(d.alcoholFreeShare2025),pct(d.alcoholFreeGrowthTo2030,0),pct(d.alcoholFreeGrowthAfter2030,0),...names.map(n=>signed(d.perCapitaDrift[n]))])}/></Card>
    <Card title="Volumes, base scenario (million hectolitres)"><Table head={['Region','Total 2025','Total 2030','Total 2035','Alcoholic 2025','Alcoholic 2035','Alcohol-free 2025','Alcohol-free 2035']}
      rows={m.volumesMhlBase.map(r=>[r.region,...r.total.map(v=>num(v)),num(r.alcoholic[0]),num(r.alcoholic[2]),num(r.alcoholFree[0],1),num(r.alcoholFree[2],1)])}/></Card>
    <Card title="Scenarios · total volume in 2030 (million hectolitres)"><Table head={['Region','2025',...m.scenarios.map(s=>`${s.name} (${pct(s.weight,0)})`)]}
      rows={m.volumes2030ByScenario.map(r=>[r.region,num(r.volume2025),...names.map(n=>num(r.volume2030[n]))])}/></Card>
    <Card title="Sub-market volume index (2025 = 1)"><Table head={['Sub-market','2025','2030','2035','CAGR 2025–35']}
      rows={m.subMarketIndex.map(s=>[s.name,num(s['2025'],2),num(s['2030'],2),num(s['2035'],2),signed(s.cagr)])}/></Card>
  </>
}

function SensitivityCards({data,list}:{data:Valuation; list:Company[]}) {
  const S=data.sensitivity, ids=list.map(c=>c.id)
  const pairName=(p:[string,string,number][])=>p.length?`${BREWER_NAMES[p[0][0]]} / ${BREWER_NAMES[p[0][1]]} (${p[0][2].toFixed(2)})`:'none'
  const pc=(x:number)=><span className={tone(x)}>{signed(x)}</span>
  const rows=[['Retained case',...ids.map(i=>pc(S.base.up[i])),pairName(S.base.pair)],...S.tornado.map(t=>[t.label,...ids.map(i=>pc(t.up[i])),pairName(t.pair)])]
  const range=list.map(c=>{const u=S.unfavorable.up[c.id], f=S.favorable.up[c.id], lo=Math.min(u,f), hi=Math.max(u,f)
    return [BREWER_NAMES[c.id],pc(S.base.up[c.id]),pc(u),pc(f),lo<=0&&hi>=0?'yes':hi<0?'no: price too high':'no: price too low']})
  const rev=list.map(c=>{const r=S.reverse[c.id], f=(x:number|null,d:number)=>x===null?'out of range':(x*d>0?'+':'')+(x*d).toFixed(1)
    return [BREWER_NAMES[c.id],pc(r.base),f(r.dm,100),f(r.dp,100),r.bu===null?'out of range':r.bu.toFixed(2)]})
  return <>
    <Card title="Sensitivity · upside of our team DCF when one assumption changes" note="One change at a time, pairs rebuilt with the same rules. Computed with the project model, not live in the browser.">
      <Table head={['Assumption',...ids.map(i=>BREWER_NAMES[i]),'Best pair (Sharpe 50/50)']} rows={rows}/></Card>
    <Card title="Is the share price inside our range?" note="All favourable = unlevered beta -0.1, EBITDA margin +1 point, price/mix +0.5 point a year. All unfavourable = the opposite. Outside the range, these assumptions alone do not explain the gap with the market.">
      <Table head={['Company','Retained case','All unfavourable','All favourable','Price inside the range?']} rows={range}/></Card>
    <Card title="Reverse DCF · what would make our DCF equal the share price" note={`One assumption at a time. Today's unlevered beta is ${S.bu0.toFixed(2)}. Exit multiple; shocks reach the team DCF through the projection model.`}>
      <Table head={['Company','Upside today','EBITDA margin to add (points)','Price/mix to add (points a year)','Unlevered beta that matches']} rows={rev}/></Card>
  </>
}

const METHOD:[string,string][]=[
  ['Retained value','Our team DCF, exit multiple, one central value (no median): beer market projected by region, revenue deduced from market volume × market share × price and mix, historical margins, team beta and WACC by region, built bottom-up for the nine brewers with the same rules and without using the share prices. The market DCF (brands and countries), the historical DCF, the consensus DCF, multiples, dividends and the analyst target are references, shown after it.'],
  ['Market','Volume = population × per-capita consumption by region, with a yearly moderation drift and an alcohol-free segment. Four scenarios change the drift.'],
  ['Company','Revenue = volume × market share × price/mix. EBITDA = revenue × margin. AB InBev and Heineken are built region by region, the others segment by segment, plus head office.'],
  ['Free cash flow','EBITDA − tax on EBIT − capex − new leases − working capital and other cash items.'],
  ['Discounting','Each region or segment has its own WACC path. Terminal value = 2035 cash flow × (1 + g) / (terminal WACC − g).'],
  ['Bridge','Enterprise value − net debt − pensions − minorities + associates, rolled forward to the valuation date at the cost of equity, less dividends, divided by the number of shares.'],
  ['Robustness','12 variants = 3 terminal growth conventions × 2 terminal value methods × 2 capex rules, each weighted over the 4 scenarios.'],
]

function Method({data}:{data:Valuation}) {
  return <>
    <Card title="Method"><dl className="lib-dl">{METHOD.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Card>
    <Card title="Assumptions" note="F = fact or reported figure · E = estimate or model output · O = judgement or assumption">
      <Table head={['Assumption','Value','Status','Note']} rows={data.assumptions.map(a=>[a.label,
        /EUR/.test(a.label)?num(a.value):/Sharpe|correlation|variants|Years/.test(a.label)?String(a.value):pct(a.value),<Badge status={a.status}/>,a.note])}/></Card>
    <Card title="Sources and their limits"><Table head={['Topic','Source','Limit']} rows={data.sources.map(s=>[s.topic,s.source,s.limit])}/></Card>
  </>
}

const SHEET=['All methods','Forecast','DCF','Sensitivity','Scenarios','Segments','Inputs'] as const

function CompanySheet({data,company:c,onBack}:{data:Valuation; company:Company; onBack:()=>void}) {
  const [tab,setTab]=useState<typeof SHEET[number]>('All methods')
  const v=c.valuation
  const f=v.final
  const cards:[string,string,string?][]=[['Price',money(c,v.price)],['Retained value',money(c,f.value)],['Upside',signed(f.upside),tone(f.upside)],['Verdict',f.verdict],
    ...data.families.map(x=>[x.label,money(c,f.families[x.id as keyof typeof f.families])] as [string,string])]
  return <main className="report">
    <div className="breadcrumb"><button className="breadcrumb-link" onClick={onBack}>Valuation</button> / <strong>{c.name}</strong></div>
    <Header data={data} eyebrow={`${c.code} · ${f.verdict}`} title={c.name}/>
    <div className="metrics-grid val-metrics">{cards.map(([label,value,cls])=><div className="metric" key={label}><div className="metric-label">{label}</div><div className={`metric-value ${cls??''}`}>{value}</div></div>)}</div>
    <Tabs value={tab} items={SHEET} onChange={setTab}/>
    {tab!=='All methods'&&<p className="lib-note">Detail of the team DCF year by year (v13 structure). The retained value is this DCF after the December normalisation and the moderate scenario.</p>}
    {tab==='All methods'&&<Methods data={data} c={c}/>}
    {tab==='Forecast'&&<Forecast c={c}/>}
    {tab==='DCF'&&<DcfTab c={c}/>}
    {tab==='Sensitivity'&&<Sensitivity c={c}/>}
    {tab==='Scenarios'&&<Scenarios c={c}/>}
    {tab==='Segments'&&<Segments c={c}/>}
    {tab==='Inputs'&&<Inputs c={c}/>}
  </main>
}

function Methods({data,c}:{data:Valuation; c:Company}) {
  const v=c.valuation, f=v.final
  const rows=f.methods.map((m,i)=>[m.label,data.families.find(x=>x.id===m.family)!.label,num(m.value,2),<span className={tone(m.value/v.price-1)}>{signed(m.value/v.price-1)}</span>,
    num(f.scenarioValues.none[i],2),num(f.scenarioValues.severe[i],2),i===1?'retained':'reference'])
  const d=f.dcfCompare, line=(label:string,val:number,up:number)=>[label,num(val,2),<span className={tone(up)}>{signed(up)}</span>]
  return <>
    <Card title={`Our team DCF against the share price and market estimates · ${v.valuationCurrency}`} note="Retained value = team DCF, after the moderate scenario. A positive upside means undervalued, a negative one overvalued. Analyst target and consensus DCF show where the market stands; the market and historical DCFs are references.">
      <Table head={['','Value per share','Against the price']} rows={[['Share price (16 Dec 2026)',num(d.price,2),'–'],line('Team DCF (bottom-up) · retained',d.team,d.upsideTeam),line('Analyst price target (12 months) · market estimate',d.analystTarget,d.upsideTarget),line('DCF on analyst consensus · market estimate',d.consensus,d.upsideConsensus),line('Market DCF (brands and countries) · reference',d.market,d.upsideMarket),line('Historical DCF (last five years) · reference',d.historical,d.upsideHistorical)]}/></Card>
  <Card title={`Fourteen methods · value per share (${v.valuationCurrency})`} note={data.valueRule}>
    <Table head={['Method','Family','Value (retained scenario)','Upside','Without scenario','Severe scenario','Role']} rows={rows}/></Card>
  </>
}

const compact=(v:number)=>Intl.NumberFormat('en',{notation:'compact'}).format(v)

function Forecast({c}:{c:Company}) {
  const chart=c.history.map(h=>({year:h.year,revenue:h.revenue,ebitda:h.ebitda,type:h.type}))
  const first=c.history.find(h=>h.type==='projected')?.year
  const rows:[string,(h:Company['history'][number])=>string][]=[['Revenue',h=>num(h.revenue)],['Growth',h=>signed(h.revenueGrowth)],['EBITDA',h=>num(h.ebitda)],['EBITDA margin',h=>pct(h.ebitdaMargin)],['FCFF',h=>num(h.fcff)],
    ['FCFF / EBITDA',h=>pct(h.fcffToEbitda)],['Capex % revenue',h=>pct(h.capexPctRevenue)],['Net debt',h=>num(h.netDebt)],['Net debt / EBITDA',h=>h.netDebtToEbitda===null?DASH:`${num(h.netDebtToEbitda,1)}x`]]
  return <>
    <Card title={`Revenue and EBITDA 2021–2035 · ${c.dcf.unit}`} note="Full colour: reported. Faded: projected.">
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={chart}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="year" {...axis}/><YAxis {...axis} width={56} tickFormatter={compact}/>
        <Tooltip contentStyle={tooltipStyle} formatter={x=>num(Number(x))}/><Legend wrapperStyle={{fontSize:12}}/>{first&&<ReferenceLine x={first} stroke="var(--muted)" strokeDasharray="4 4"/>}
        <Bar isAnimationActive={false} dataKey="revenue" name="Revenue" fill="#dfa654">{chart.map(r=><Cell key={r.year} fillOpacity={r.type==='reported'?1:.45}/>)}</Bar>
        <Bar isAnimationActive={false} dataKey="ebitda" name="EBITDA" fill="#76a899">{chart.map(r=><Cell key={r.year} fillOpacity={r.type==='reported'?1:.45}/>)}</Bar>
      </ComposedChart></ResponsiveContainer></div></Card>
    <Card title={`Full table · ${c.dcf.unit}`} note="P = projected. A dash means the figure was not collected; it is not estimated.">
      <Table head={['',...c.history.map(h=>`${h.year}${h.type==='projected'?'P':''}`)]} rows={rows.map(([label,get])=>[label,...c.history.map(get)])}/></Card>
  </>
}

function DcfTab({c}:{c:Company}) {
  const d=c.dcf, [index,setIndex]=useState(0)
  const u:Unit|undefined=d.units[index]
  const years=d.units[0].years
  const line=(label:string,values:number[]|undefined,format:(x:number)=>string=x=>num(x))=>values?[[label,...values.map(format)]]:[]
  const rows=u?[...line('Revenue',u.revenue),...line('EBITDA',u.ebitda),...line('D&A',u.da),...line('Tax on EBIT',u.tax),...line('Capex',u.capex),...line('New leases',u.leases),...line('Working capital & other',u.workingCapital),
    ...line('Capex + leases + working capital',u.capexLeasesWc),...line('FCFF',u.fcff),...line('WACC',u.wacc,x=>pct(x,2)),...line('Discount factor',u.discountFactor,x=>num(x,3)),...line('Present value',u.pv)]:[]
  const h=d.headOffice
  const head=[...line('FCFF',h.fcff),...line('WACC',h.wacc,x=>pct(x,2)),...line('Discount factor',h.discountFactor,x=>num(x,3)),...line('Present value',h.pv)]
  const terminal=(t:{terminalValue:number; terminalWacc:number; pvTerminal:number; pv:number[]})=>`Explicit present value ${num(t.pv.reduce((a,b)=>a+b,0))} · terminal value ${num(t.terminalValue)} (WACC ${pct(t.terminalWacc,2)}, g ${pct(d.terminalGrowth)}) · present value of terminal value ${num(t.pvTerminal)}`
  return <>
    {u&&<Card title={`Year by year · ${d.unit}`} note={terminal(u)}>
      <label className="map-select-label">Region or segment<select aria-label="Region or segment" value={index} onChange={e=>setIndex(Number(e.target.value))}>{d.units.map((x,i)=><option key={x.name} value={i}>{x.name}</option>)}</select></label>
      <Table head={['',...years]} rows={rows}/></Card>}
    <Card title={`Head office and unallocated costs · ${d.unit}`} note={terminal(h)}>{h.fcff.some(x=>x)?<Table head={['',...years]} rows={head}/>:<p>No separate head-office or unallocated cost in this model.</p>}</Card>
    <Bridge c={c}/>
  </>
}

function Bridge({c}:{c:Company}) {
  const d=c.dcf
  const isTotal=(label:string)=>/^(Enterprise|Equity) value/.test(label)
  // The roll-forward to the valuation date is not a line of the file: it is the gap between the two equity values.
  const items=d.bridge.map(b=>({...b}))
  const end=items[items.length-1], dividends=items[items.length-2], before=items[items.length-3]
  items.splice(items.length-2,0,{label:`Roll-forward to ${d.valuationDate}`,value:end.value-before.value-dividends.value})
  let running=0
  const bars=items.map(b=>{
    const total=isTotal(b.label), from=total?0:running
    running=total?b.value:running+b.value
    return {label:b.label,value:b.value,range:[Math.min(from,running),Math.max(from,running)],fill:total?'#dfa654':b.value<0?'#c77f72':'#73a88b'}
  })
  return <Card title="From enterprise value to value per share" note={`Value per share = equity at ${d.valuationDate} / ${num(d.sharesMillion,1)} million shares / ${num(d.fxPerValueUnit,4)} = ${money(c,c.valuation.value)}.`}>
    <div className="val-waterfall"><ResponsiveContainer width="100%" height="100%"><BarChart data={bars} layout="vertical" margin={{left:8,right:12}}><CartesianGrid stroke="var(--line)" horizontal={false}/><XAxis type="number" {...axis} tickFormatter={compact}/>
      <YAxis type="category" dataKey="label" {...axis} width={170} interval={0} tick={{fontSize:10,fill:'var(--muted)'}}/><Tooltip contentStyle={tooltipStyle} formatter={(_x,_n,p)=>[num(p.payload.value),d.unit]}/>
      <Bar dataKey="range" isAnimationActive={false}>{bars.map(b=><Cell key={b.label} fill={b.fill}/>)}</Bar></BarChart></ResponsiveContainer></div>
    <Table head={['Step',d.unit]} rows={[...items.map(b=>[b.label,num(b.value)]),['Shares (million)',num(d.sharesMillion,1)],[`Value per share (${c.valuation.valuationCurrency})`,num(c.valuation.value,2)]]}/>
  </Card>
}

function Sensitivity({c}:{c:Company}) {
  const d=c.dcf, s=d.sensitivity, v=c.valuation
  const [shift,setShift]=useState(0), [g,setG]=useState(d.terminalGrowth)
  // Keep terminal WACC at least one point above terminal growth.
  const lowest=lowestTerminalWacc(d)
  const minShift=Math.max(-.015,Math.ceil((g+.01-lowest)*400+.0001)/400)
  const maxG=Math.min(d.terminalGrowth+.01,Math.floor((lowest+shift-.01-d.terminalGrowth)*400-.0001)/400+d.terminalGrowth)
  const value=whatIfValue(d,v.value,shift,g)
  const colour=(x:number)=>{const u=x/v.price-1;return `color-mix(in srgb, ${u>=0?'var(--positive)':'var(--negative)'} ${Math.min(70,12+Math.abs(u)*80)}%, transparent)`}
  return <>
    <Card title={`Value per share (${v.valuationCurrency}) · WACC shift × terminal growth`} note={`Price: ${money(c,v.price)}. Green: above the price. Red: below. Normalised terminal cash flow held fixed.`}>
      <div className="lib-scroll"><table className="lib-table val-table val-heat"><thead><tr><th>WACC shift / g</th>{s.terminalGrowth.map(x=><th key={x}>{pct(x,2)}</th>)}</tr></thead>
        <tbody>{s.waccShift.map((w,i)=><tr key={w}><td>{w>0?'+':''}{(w*100).toFixed(1)} pt</td>{s.valuePerShare[i].map((x,j)=><td key={j} className="num" style={{background:colour(x)}}>{num(x,x<200?1:0)}</td>)}</tr>)}</tbody></table></div></Card>
    <Card title="What if?" note="Recalculated in the browser from the year by year cash flows. Terminal WACC is kept at least 1 point above g.">
      <label className="val-slider"><span>Change to every WACC: <strong>{shift>0?'+':''}{(shift*100).toFixed(2)} pt</strong></span><input type="range" aria-label="WACC change" min={minShift} max={.015} step={.0025} value={shift} onChange={e=>setShift(Number(e.target.value))}/></label>
      <label className="val-slider"><span>Terminal growth g: <strong>{pct(g,2)}</strong></span><input type="range" aria-label="Terminal growth" min={d.terminalGrowth-.01} max={maxG} step={.0025} value={g} onChange={e=>setG(Number(e.target.value))}/></label>
      <div className="val-result"><strong>{money(c,value)}</strong><span className={tone(value/v.price-1)}>{signed(value/v.price-1)} against the price</span><button className="val-link" onClick={()=>{setShift(0);setG(d.terminalGrowth)}}>Reset</button></div></Card>
  </>
}

function Scenarios({c}:{c:Company}) {
  const v=c.valuation
  const bars=v.variants.map(x=>({label:x.label,upside:x.upside*100}))
  return <>
    <Card title="Four market scenarios"><Table head={['Scenario','Weight',`Value (${v.valuationCurrency})`,`Upside vs ${num(v.price,2)}`]} rows={v.scenarios.map(s=>[s.name,pct(s.weight,0),num(s.valuePerShare,2),<span className={tone(s.upside)}>{signed(s.upside)}</span>])}/></Card>
    <Card title="Twelve DCF variants · upside against the price (%)">
      <div className="val-waterfall"><ResponsiveContainer width="100%" height="100%"><BarChart data={bars} layout="vertical"><CartesianGrid stroke="var(--line)" horizontal={false}/><XAxis type="number" {...axis}/><YAxis type="category" dataKey="label" {...axis} width={190} interval={0} tick={{fontSize:10,fill:'var(--muted)'}}/>
        <Tooltip contentStyle={tooltipStyle} formatter={x=>`${Number(x).toFixed(1)}%`}/><ReferenceLine x={0} stroke="var(--text)"/><Bar dataKey="upside" isAnimationActive={false}>{bars.map(b=><Cell key={b.label} fill={b.upside>=0?'#73a88b':'#c77f72'}/>)}</Bar></BarChart></ResponsiveContainer></div>
      <Table head={['Variant','Upside']} rows={v.variants.map(x=>[x.label,<span className={tone(x.upside)}>{signed(x.upside)}</span>])}/></Card>
  </>
}

function Segments({c}:{c:Company}) {
  const years=c.segments[0]?.years??[]
  return <Card title={`Regions and segments · revenue (${c.dcf.unit})`}>
    <Table head={['Region / segment','Beer share','Market share 2025',...years.map(y=>`Alcoholic ${y}`),...years.map(y=>`Alcohol-free ${y}`)]}
      rows={c.segments.map(s=>[s.name,pct(s.beerShare,0),pct(s.marketShare2025),...s.revenueAlcoholicBeer.map(x=>num(x)),...s.revenueAlcoholFree.map(x=>num(x))])}/></Card>
}

// The file stores ratios as fractions; show those as percentages and leave the rest as they are.
function inputValue(label:string,value:number|string|null) {
  if(value===null)return DASH
  if(typeof value==='string')return value
  if(/year/i.test(label))return String(value)
  if(Math.abs(value)<1&&value!==0&&/%|growth|rate|spread|yield|wacc|cost|weight|share of|ronic|calibration value/i.test(label)&&!/per unit|factor|conversion/i.test(label))return pct(value,2)
  return value.toLocaleString('en-US',{maximumFractionDigits:2})
}

function Inputs({c}:{c:Company}) {
  return <Card title="Inputs used by the model" note="F = fact or reported figure · E = estimate or model output · O = judgement or assumption. A dash means the file gives no status.">
    <Table head={['Input','Value','Status','Note']} rows={c.dcf.inputs.map(i=>[i.label,inputValue(i.label,i.value),<Badge status={i.status}/>,<span className="val-note">{i.note??''}</span>])}/></Card>
}

// Card shown on the brewer sheet of the Companies page.
export function ValuationCard({id,onOpen}:{id:string; onOpen:(id:string)=>void}) {
  const {data}=useValuation()
  if(!data)return null
  const c=data.companies[id]
  return <Card title={`Valuation · ${BREWER_NAMES[id]}`} note={`Data as of ${data.meta.dataAsOf}. Student case study. Not investment advice. Static data, no live prices. Model figures can differ from the library above because definitions differ (for example FY2025 EBITDA).`}>
    {c?<div className="val-result"><strong>{money(c,c.valuation.final.value)}</strong><span className={tone(c.valuation.final.upside)}>{signed(c.valuation.final.upside)} against the price · {c.valuation.final.verdict}</span><button className="val-link" onClick={()=>onOpen(id)}>Open valuation</button></div>:<p>No DCF.</p>}
  </Card>
}

// One page on the retained value: how it is built, company by company, the twelve variants, the market's view and the sensitivities.
function OurDcf({data,onOpen}:{data:Valuation; onOpen:(id:string)=>void}) {
  const list=sorted(data), td=data.teamDcf
  const m=(_c:Company,v:number)=>num(v,2)
  const steps:[string,string][]=[
    ['1. The beer market','Population × beer consumption per head by region, with a yearly moderation drift and an alcohol-free segment (Market assumptions tab). Four market scenarios change the drift.'],
    ['2. Revenue of each group','Market volume × the group\'s market share × price and mix, region by region for AB InBev and Heineken, segment by segment for the others. Revenue is deduced from the market, not from the group\'s own past growth.'],
    ['3. Margins, investment and tax','EBITDA margin from each group\'s own history, corrected to the 2025 EBITDA of the group (factor below); capex linked to fixed assets and growth; tax by country; lease and working-capital items.'],
    ['4. Discounting','Team unlevered beta re-levered with each group\'s debt, risk-free rate and equity premium by currency, country risk by region. Each region has its own WACC path; the terminal WACC is the weighted one.'],
    ['5. Terminal value','Retained: exit multiple at the end of 2035. The perpetual-growth value (long-term growth = inflation of the currency, normalised with the volume trend) is shown next to it.'],
    ['6. Bridge to the share price','Enterprise value minus net debt, pensions and minorities, plus investments, divided by shares, rolled forward to the valuation date.'],
    ['7. Moderate scenario','Where 2026 results are weaker than our projection, revenue and margin are lowered (full effect to 2028, none from 2030). The factor below is applied to enterprise value; net debt does not move.'],
    ['8. Verdict','Value per share against the share price on 16 December 2026: above = undervalued, below = overvalued. Nothing starts from the price or from the other methods.']]
  const upv=(c:Company)=>c.valuation.final.variantUpsides.moderate
  const chart=list.map(c=>({name:BREWER_NAMES[c.id],ours:c.valuation.final.upside*100,target:c.valuation.final.dcfCompare.upsideTarget*100,consensus:c.valuation.final.dcfCompare.upsideConsensus*100}))
  return <>
    <Card title="Our DCF, from the beer market to the share price" note={data.valueRule}>
      <dl className="lib-dl">{steps.map(([t,x])=><div key={t}><dt>{t}</dt><dd>{x}</dd></div>)}</dl></Card>
    <Card title="Inputs and value per share, company by company" note="Per share, in the listing currency. EBITDA factor = 1 − w + w × Yahoo EBITDA / model EBITDA (w = 0.5), applied to the exit-multiple value so that the 2025 EBITDA matches the market data. Click a company for the year-by-year sheet of the earlier DCF.">
      <Table head={['Company','Long-term growth','WACC (before supplement)','Risk supplement','EBITDA 2025 model','EBITDA 2025 Yahoo','EBITDA factor','Perpetual-growth value','Exit-multiple value','Scenario factor','Net debt per share','Retained (exit, after scenario)','Price','Upside']} wrap rows={list.map(c=>{const t=td.companies[c.id], f=c.valuation.final;return [
        <button className="val-link" onClick={()=>onOpen(c.id)}>{c.name}</button>,pct(t.terminalGrowth),pct(t.waccBefore,2),pct(t.riskSupplement,2),num(t.ebitda2025Model),num(t.ebitda2025Yahoo),num(t.ebitdaFactor,3),m(c,t.gordonPerShare),m(c,t.exitPerShare),num(t.scenarioFactor,3),m(c,t.scenarioNetDebtPerShare),<strong>{m(c,f.value)}</strong>,m(c,c.valuation.price),<span className={tone(f.upside)}>{signed(f.upside)}</span>]})}/></Card>
    <Card title="Value after the moderate scenario, by terminal value" note="Retained = exit multiple. The perpetual-growth value is higher for most groups: it is the optimistic reading of the same cash flows.">
      <Table head={['Company','Perpetual growth','vs price','Exit multiple (retained)','vs price']} rows={list.map(c=>{const t=td.companies[c.id];return [c.name,m(c,t.gordonAfterScenario),<span className={tone(t.gordonAfterScenario/c.valuation.price-1)}>{signed(t.gordonAfterScenario/c.valuation.price-1)}</span>,<strong>{m(c,t.exitAfterScenario)}</strong>,<span className={tone(t.exitAfterScenario/c.valuation.price-1)}>{signed(t.exitAfterScenario/c.valuation.price-1)}</span>]})}/></Card>
    <Card title="Twelve variants · upside against the price" note={`Discount rate −0.5 / 0 / +0.5 point × long-term growth −0.25 / +0.25 point × two terminal values. Order: ${td.variantLabels.map((l,i)=>`V${i+1} ${l}`).join(' · ')}. They only test the sign of the spread; they do not set the value.`}>
      <Table head={['Company',...td.variantLabels.map((_,i)=>`V${i+1}`),'Lowest','Highest']} rows={list.map(c=>{const v=upv(c);return [c.name,...v.map(x=><span className={tone(x)}>{signed(x,0)}</span>),signed(Math.min(...v),0),signed(Math.max(...v),0)]})}/></Card>
    <Card title="Our value against the market's view" note="Upside against the price. Analyst target = 12-month price target; consensus DCF = our DCF engine fed with the analysts' forecasts. Where the signs differ, the gap has to be explained (Sensitivity and reverse DCF below).">
      <div style={{height:300}}><ResponsiveContainer><BarChart data={chart}><CartesianGrid stroke="#2a3a40" vertical={false}/><XAxis dataKey="name" {...axis}/><YAxis {...axis} tickFormatter={v=>`${v}%`}/><Tooltip {...tooltipStyle} formatter={(v)=>`${Number(v).toFixed(0)}%`}/><Legend/><ReferenceLine y={0} stroke="#8a8f86"/>
        <Bar dataKey="ours" name="Our DCF" fill="#dfa654"/><Bar dataKey="target" name="Analyst target" fill="#73a88b"/><Bar dataKey="consensus" name="Consensus DCF" fill="#8fa9c9"/></BarChart></ResponsiveContainer></div></Card>
    <SensitivityCards data={data} list={list}/>
  </>
}
