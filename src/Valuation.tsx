import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BREWER_NAMES } from './Library'
import { Card, DASH, Header, Metrics, Table, Tabs, axis, longDate, num, pct, signed, tone, tooltipStyle, useModel, type Company, type Model, type Year } from './valuationData'

export const money=(c:Company,v:number)=>`${num(v,v<1000?2:0)} ${c.currency}`
export const byUpside=(data:Model)=>Object.values(data.companies).sort((a,b)=>b.upside.kept-a.upside.kept)
export const Gap=({v,digits=0}:{v:number|null|undefined; digits?:number})=><span className={tone(v)}>{signed(v,digits)}</span>
const compact=(v:number)=>Intl.NumberFormat('en',{notation:'compact'}).format(v)
const PARTS=[['dcf','Our DCF (half)'],['evEbitda','EV/EBITDA (a quarter)'],['pe','P/E (a quarter)']] as const
const CHECKS=[['dividends','Dividends and buybacks'],['analysts','Analyst target']] as const

export default function ValuationPage({company,onOpen}:{company:string|null; onOpen:(id:string|null)=>void}) {
  const {data,failed}=useModel()
  const [tab,setTab]=useState<'Overview'|'Beer market'|'Market share'|'Method & sources'>('Overview')
  if(!data)return <main className="report"><p>{failed?'The valuation data could not load.':'Loading valuation…'}</p></main>
  const selected=company?data.companies[company]:undefined
  if(selected)return <CompanySheet key={selected.id} data={data} company={selected} onBack={()=>onOpen(null)}/>
  return <main className="report">
    <Header data={data} eyebrow="Eight brewers · three methods" title="Valuation"/>
    <Tabs value={tab} items={['Overview','Beer market','Market share','Method & sources'] as const} onChange={setTab}/>
    {tab==='Overview'&&<Overview data={data} onOpen={onOpen}/>}
    {tab==='Beer market'&&<Market data={data}/>}
    {tab==='Market share'&&<Shares data={data} onOpen={onOpen}/>}
    {tab==='Method & sources'&&<Method/>}
  </main>
}

function Overview({data,onOpen}:{data:Model; onOpen:(id:string)=>void}) {
  const list=byUpside(data)
  return <>
    <Card title="Value per share" note="Value = half our DCF, a quarter EV/EBITDA, a quarter P/E. Fair price means between −5% and +5% of the share price. Click a company to see its accounts and its DCF.">
      <Table head={['Company','Share price','Value','Value against price','Our DCF alone','Verdict','Sales growth we expect','Sales growth in the price','WACC']} rows={list.map(c=>[
        <button className="val-link" onClick={()=>onOpen(c.id)}>{c.name}</button>,money(c,c.price),<strong>{money(c,c.value)}</strong>,<Gap v={c.upside.kept}/>,<Gap v={c.upside.dcf}/>,c.verdict,signed(c.growth),signed(c.growthInPrice),pct(c.wacc)])}/>
      <p className="lib-note">No DCF: {data.withoutDcf.map(id=>BREWER_NAMES[id]).join(', ')}.</p>
    </Card>
    <Ranges data={data} list={list} onOpen={onOpen}/>
    <Card title="The three methods and two checks" note="EV/EBITDA and P/E give a company the median multiple of the other brewers, even when they grow faster. They cannot see our market forecast, so our DCF counts for half. Dividends and analyst targets are only checks.">
      <Table head={['Company',...PARTS.map(c=>c[1]),'Value we keep',...CHECKS.map(c=>c[1]),'EV/EBITDA today','P/E today']} rows={list.map(c=>[c.name,...PARTS.map(([k])=><Gap v={c.upside[k]}/>),<strong><Gap v={c.upside.kept}/></strong>,...CHECKS.map(([k])=><Gap v={c.upside[k]}/>),`${num(c.evEbitda,1)}x`,`${num(c.pe,1)}x`])}/></Card>
  </>
}

// Range of the value over the four market scenarios. Diamonds show the three methods.
function Ranges({data,list,onOpen}:{data:Model; list:Company[]; onOpen:(id:string)=>void}) {
  const low=-.4, high=1
  const at=(v:number)=>`${(Math.min(high,Math.max(low,v))-low)/(high-low)*100}%`
  return <Card title="Our value in the four market scenarios, against the share price" note={`Bar: lowest to highest of the four scenarios (${data.scenarioNames.join(', ')}). Dot: base scenario. Diamonds: our DCF, EV/EBITDA and P/E, each alone. Vertical line: the share price.`}>
    <div className="val-field">{list.map(c=>{const min=Math.min(...c.scenarios), max=Math.max(...c.scenarios);return <div className="val-field-row" key={c.id}>
      <button className="val-link" onClick={()=>onOpen(c.id)}>{c.name}</button>
      <div className="val-track">
        {[-.25,.25,.5,.75].map(t=><i key={t} className="val-grid" style={{left:at(t)}}/>)}<i className="val-zero" style={{left:at(0)}}/>
        {min<0&&<b className="val-range neg" style={{left:at(min),right:`calc(100% - ${at(Math.min(0,max))})`}}/>}
        {max>0&&<b className="val-range pos" style={{left:at(Math.max(0,min)),right:`calc(100% - ${at(max)})`}}/>}
        {PARTS.map(([k,label])=><span key={k} className="val-diamond" style={{left:at(c.upside[k]),color:'var(--panel)'}} title={`${label} ${signed(c.upside[k],0)}`}/>)}
        <span className={`val-dot ${tone(c.upside.kept)}`} style={{left:at(c.upside.kept)}} title={`Our value ${signed(c.upside.kept,0)}`}/>
      </div>
      <small>{signed(min,0)} to {signed(max,0)}</small>
    </div>})}
      <div className="val-field-row val-scale"><span/><div className="val-track">{[-.25,0,.25,.5,.75,1].map(t=><em key={t} style={{left:at(t)}}>{signed(t,0)}</em>)}</div><span/></div>
    </div>
  </Card>
}

function Market({data}:{data:Model}) {
  const [scenario,setScenario]=useState(data.scenarioNames[0])
  const [zone,setZone]=useState(data.market.zones[0].id)
  const s=data.scenarioNames.indexOf(scenario), {years,zones}=data.market, z=zones.find(x=>x.id===zone)!
  const total=(i:number,k:number)=>zones.reduce((a,x)=>a+x.volumes[i][k],0)
  const colours=['#dfa654','#c77f72','#73a88b','#8fa9c9']
  const chart=years.map((y,k)=>Object.fromEntries([['year',y],...data.scenarioNames.map((n,i)=>[n,z.volumes[i][k]])]))
  const row=(name:string,v:number[])=>[name,...v.map(x=>num(x,x<20?1:0)),<Gap v={v[2]/v[0]-1}/>]
  return <>
    <Card title="Beer volumes by region (million hectolitres)" note="Population × litres per person, region by region, to 2100. The base scenario weighs 45%, the health shock 20%, the Latin American rebound 20% and the Asian and African rebound 15%. The weights are our judgement.">
      <Tabs value={scenario} items={data.scenarioNames} onChange={setScenario}/>
      <Table head={['Region',...years,'2025 to 2035']} rows={[...zones.map(x=>row(x.name,x.volumes[s])),row('World',years.map((_,k)=>total(s,k)))]}/></Card>
    <Card title={`${z.name} · four scenarios`}>
      <label className="map-select-label">Region<select aria-label="Region" value={zone} onChange={e=>setZone(e.target.value)}>{zones.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={chart} margin={{left:-6}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="year" {...axis}/><YAxis {...axis} domain={['auto','auto']}/><Tooltip contentStyle={tooltipStyle} formatter={v=>`${num(Number(v),1)} million hl`}/><Legend wrapperStyle={{fontSize:11}}/>
        {data.scenarioNames.map((n,i)=><Line key={n} dataKey={n} stroke={colours[i]} strokeDasharray={i?'5 4':undefined} strokeWidth={i?1.6:2.4} dot={false} isAnimationActive={false}/>)}</LineChart></ResponsiveContainer></div></Card>
  </>
}

const divisionRows=(c:Company)=>c.divisions.map(d=>[d.name,pct(d.sales2026,0),pct(d.share2025),pct(d.share2030),pct(d.share2035),<Gap v={d.market} digits={1}/>,<Gap v={d.shareGain} digits={1}/>,<Gap v={d.priceMix} digits={1}/>,<Gap v={d.sales} digits={1}/>])
const DIVISION_HEAD=['Region or activity','Part of sales 2026','Share 2025','Share 2030','Share 2035','Beer market a year','Share effect a year','Real price and mix a year','Sales a year to 2035']
const DIVISION_NOTE='Beer market and share: yearly averages from 2026 to 2030. Prices: above inflation, 2027 to 2030. Sales = beer market × market share × prices. Shares are averages over the countries where the group sells; activities outside beer have none.'

function Shares({data,onOpen}:{data:Model; onOpen:(id:string)=>void}) {
  const [id,setId]=useState(data.chosen.long)
  const c=data.companies[id], divisions=c.divisions
  return <>
    <Card title="Who wins and who loses market share" note={DIVISION_NOTE}>
      <label className="map-select-label">Company<select aria-label="Company" value={id} onChange={e=>setId(e.target.value)}>{Object.values(data.companies).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <Table head={DIVISION_HEAD} rows={divisionRows({...c,divisions:shareOfSales(divisions)})}/>
      <button className="val-link" onClick={()=>onOpen(id)}>Open the sheet of {c.name} →</button></Card>
    <Card title="What market share does to the value of each company" note="In % of today's share price. A company can lose share and still be worth more than its price: our DCF already counts the loss.">
      <Table head={['Company','Beer market','Market share','Prices and premium','Our DCF against price']} rows={byUpside(data).map(x=>[x.name,<Gap v={x.steps[1]}/>,<Gap v={x.steps[2]}/>,<Gap v={x.steps[3]}/>,<Gap v={x.upside.dcf}/>])}/></Card>
  </>
}
const shareOfSales=(d:Company['divisions'])=>{const total=d.reduce((a,x)=>a+x.sales2026,0);return d.map(x=>({...x,sales2026:x.sales2026/total}))}

const METHOD:[string,string][]=[
  ['Beer market','Population × beer per person, in 14 regions, to 2100. Four scenarios.'],
  ['Sales','Market volume × market share × price and mix, for each region or activity of each company.'],
  ['Accounts','EBITDA margin moves with prices, costs and savings. We project the income statement, the debt and the cash flows to 2035. Debt costs more or less as old loans are replaced.'],
  ['Free cash flow','EBITDA − tax − investment − leases − working capital.'],
  ['WACC','Same method for all: asset beta of 0.566, then the debt, the tax and the country risk of each company. One WACC per region.'],
  ['After 2035','No perpetual growth rate typed by hand. The cash flows continue to 2100 with our market forecast. We then calculate the g and the terminal value that give the same result.'],
  ['Value per share','Enterprise value − net debt − pensions − minorities + associates, divided by the number of shares.'],
  ['Value we keep','Half our DCF, a quarter EV/EBITDA, a quarter P/E. The multiples are the median of the other brewers today, so they do not move with our market scenarios.'],
  ['Checks','Dividends and analyst targets are shown next to the value. They never change it.'],
]
const SOURCES:[string,string,string][]=[
  ['Beer volumes and scenarios','IWSR data in Beer Terminal, IWSR first half of 2026','Regional averages; the path after 2030 is our estimate'],
  ['Population to 2100','United Nations, World Population Prospects 2024','Medium variant'],
  ['Accounts, prices, consensus','Yahoo Finance, 21 and 22 December 2026','Definitions can differ from company reports'],
  ['Third quarter 2026 results','Company releases','Used to check the 2026 starting point'],
  ['Risk premium and country risk','Aswath Damodaran, NYU Stern, 2026','Implied premium of December 2026, country premiums of January 2026'],
  ['Interest rates and inflation','Federal Reserve, ECB, Bank of Japan, Trading Economics','Rates of December 2026'],
]

function Method() {
  return <>
    <Card title="Method"><dl className="lib-dl">{METHOD.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Card>
    <Card title="Sources and their limits"><Table wrap head={['Topic','Source','Limit']} rows={SOURCES}/></Card>
  </>
}

const SHEET=['Value','Accounts','DCF','WACC and g','Scenarios','Regions'] as const

function CompanySheet({data,company:c,onBack}:{data:Model; company:Company; onBack:()=>void}) {
  const [tab,setTab]=useState<typeof SHEET[number]>('Value')
  return <main className="report">
    <div className="breadcrumb"><button className="breadcrumb-link" onClick={onBack}>Valuation</button> / <strong>{c.name}</strong></div>
    <Header data={data} eyebrow={`${c.code} · ${c.verdict}`} title={c.name}/>
    <Metrics items={[['Share price',money(c,c.price)],['Our value',money(c,c.value)],['Value against price',signed(c.upside.kept,0),tone(c.upside.kept)],['Our DCF alone',money(c,c.dcfValue)],['WACC',pct(c.wacc)]]}/>
    <Tabs value={tab} items={SHEET} onChange={setTab}/>
    {tab==='Value'&&<><Steps data={data} c={c}/><Expectations c={c}/><Card title="How we get the value" note="Dividends and analyst targets do not change the value.">
      <Table head={['Method','Against the price']} rows={[...PARTS.map(([k,label])=>[label,<Gap v={c.upside[k]}/>]),[<strong>Value we keep</strong>,<strong><Gap v={c.upside.kept}/></strong>],...CHECKS.map(([k,label])=>[label,<Gap v={c.upside[k]}/>])]}/></Card></>}
    {tab==='Accounts'&&<Accounts c={c}/>}
    {tab==='DCF'&&<><Flows c={c}/><Bridge c={c}/></>}
    {tab==='WACC and g'&&<WaccGrid data={data} c={c}/>}
    {tab==='Scenarios'&&<Card title="Our value in the four market scenarios" note="Only the DCF moves with the market. The multiples stay at today's level."><Table head={['Scenario','Weight','Value per share','Against the price','Our DCF alone']} rows={[...c.scenarios.map((u,i)=>[data.scenarioNames[i],pct(data.scenarioWeights[i],0),money(c,c.price*(1+u)),<Gap v={u}/>,<Gap v={c.dcfScenarios[i]}/>]),['Weighted average','100%',money(c,c.price*(1+c.scenarioMean)),<Gap v={c.scenarioMean}/>,<Gap v={c.dcfScenarios.reduce((a,u,i)=>a+u*data.scenarioWeights[i],0)}/>]]}/></Card>}
    {tab==='Regions'&&<Card title="Sales by region or activity" note={DIVISION_NOTE}><Table head={DIVISION_HEAD} rows={divisionRows({...c,divisions:shareOfSales(c.divisions)})}/></Card>}
  </main>
}

// Waterfall from today's results to our value, in % of the share price.
export function Steps({data,c}:{data:Model; c:Company}) {
  let running=0
  const bars=data.stepLabels.map((label,i)=>{const from=i?running:0; running+=c.steps[i]
    return {label,value:c.steps[i],range:[Math.min(from,running)*100,Math.max(from,running)*100],fill:i?(c.steps[i]<0?'#c77f72':'#73a88b'):'#8fa9c9'}})
  bars.push({label:'Our DCF against the price',value:running,range:[Math.min(0,running)*100,Math.max(0,running)*100],fill:'#dfa654'})
  return <Card title={`${c.name}: from today to our DCF (% of the share price)`} note="Each bar changes one group of assumptions, in this order. A different order would share the effects differently, but the last bar would not move.">
    <div className="val-waterfall"><ResponsiveContainer width="100%" height="100%"><BarChart data={bars} layout="vertical" margin={{left:8,right:20}}><CartesianGrid stroke="var(--line)" horizontal={false}/><XAxis type="number" {...axis} tickFormatter={v=>`${v}%`}/><YAxis type="category" dataKey="label" {...axis} width={170} interval={0} tick={{fontSize:11,fill:'var(--muted)'}}/>
      <Tooltip contentStyle={tooltipStyle} formatter={(_x,_n,p)=>[signed(p.payload.value,1),'Effect']}/><ReferenceLine x={0} stroke="var(--text)"/><Bar dataKey="range" isAnimationActive={false}>{bars.map(b=><Cell key={b.label} fill={b.fill}/>)}</Bar></BarChart></ResponsiveContainer></div></Card>
}

function Expectations({c}:{c:Company}) {
  return <Card title="What we expect and what the price expects" note="The price column is the growth that would make our DCF equal to the share price, one assumption at a time.">
    <Table head={['A year','We expect','The price expects']} rows={[['Sales growth, 2026 to 2035',signed(c.growth),signed(c.growthInPrice)],['Growth after 2035 (g)',signed(c.g),signed(c.gInPrice)]]}/></Card>
}

function Accounts({c}:{c:Company}) {
  const h=c.history, m=(k:keyof Year)=>(y:Year)=>num(y[k] as number|null)
  const rows:[string,(y:Year)=>string][]=[['Sales',m('revenue')],['EBITDA',m('ebitda')],['EBITDA margin',y=>y.ebitda!==null&&y.revenue?pct(y.ebitda/y.revenue):DASH],['Depreciation',m('da')],['Restructuring and one-off costs',y=>y.type==='reported'||y.ebit===null||y.ebitda===null||y.da===null?DASH:num(y.ebit-y.ebitda-y.da)],['EBIT',m('ebit')],['Net interest',m('interest')],['Tax',m('tax')],['Net income',m('netIncome')],
    ['Investment',m('capex')],['Free cash flow (FCFF)',m('fcff')],['Dividends',m('dividends')],['Buybacks',m('buybacks')],['Net debt',m('netDebt')],['Net debt / EBITDA',y=>y.netDebtToEbitda===null?DASH:`${num(y.netDebtToEbitda,1)}x`]]
  return <>
    <Card title={`Sales and EBITDA · ${c.unit}`} note="Full colour: reported. Faded: our projection.">
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={h}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="year" {...axis}/><YAxis {...axis} width={56} tickFormatter={compact}/><Tooltip contentStyle={tooltipStyle} formatter={x=>num(Number(x))}/><Legend wrapperStyle={{fontSize:12}}/>
        <Bar isAnimationActive={false} dataKey="revenue" name="Sales" fill="#dfa654">{h.map(y=><Cell key={y.year} fillOpacity={y.type==='reported'?1:.45}/>)}</Bar>
        <Bar isAnimationActive={false} dataKey="ebitda" name="EBITDA" fill="#73a88b">{h.map(y=><Cell key={y.year} fillOpacity={y.type==='reported'?1:.45}/>)}</Bar></ComposedChart></ResponsiveContainer></div></Card>
    <Card title={`Income statement, cash and debt · ${c.unit}`} note="E = our projection. A dash means the figure was not collected. Past one-off costs sit below EBIT, in the net income.">
      <Table head={['',...h.map(y=>`${y.year}${y.type==='projected'?'E':''}`)]} rows={rows.map(([label,get])=>[label,...h.map(get)])}/></Card>
  </>
}

const PERIODS=['2027 to 2035','2036 to 2050','2051 to 2075','2076 to 2100']
export function Flows({c}:{c:Company}) {
  const d=c.dcfYears
  return <Card title={`Cash flows and their value today · ${c.unit}`} note={`Yearly cash flows to 2035, then selected years to 2100. Where the value comes from: ${PERIODS.map((p,i)=>`${p} ${pct(c.valueSplit[i],0)}`).join(', ')}.`}>
    <Table head={['',...d.years]} rows={[['Free cash flow (FCFF)',...d.fcff.map(v=>num(v))],['WACC',...d.wacc.map(v=>pct(v))],['Value today',...d.pv.map(v=>num(v))],['Part of the value reached',...d.cumulative.map(v=>pct(v,0))]]}/></Card>
}

export function Bridge({c}:{c:Company}) {
  return <Card title="From cash flows to one share" note={`${num(c.shares,1)} million shares. Per share figures are in ${c.currency}.`}>
    <Table head={['Step',c.unit,`Per share (${c.currency})`]} rows={c.bridge.map((b,i)=>i===c.bridge.length-1?[<strong>{b.label}</strong>,<strong>{num(b.value)}</strong>,<strong>{num(b.perShare,2)}</strong>]:[b.label,num(b.value),num(b.perShare,2)])}/></Card>
}

export function WaccGrid({data,c}:{data:Model; c:Company}) {
  const colour=(u:number)=>`color-mix(in srgb, ${u>=0?'var(--positive)':'var(--negative)'} ${Math.min(70,10+Math.abs(u)*90)}%, transparent)`
  const shift=(v:number)=>v?`${v>0?'+':'−'}${Math.abs(v*100).toFixed(1)} pt`:'Base'
  return <Card title={`${c.name}: our DCF against the price when WACC and g change`} note={`Base: WACC ${pct(c.wacc)} in 2027 and ${pct(c.waccLong)} after 2035, g ${pct(c.g)}. The WACC change applies to every year. The price itself expects a g of ${pct(c.gInPrice)}.`}>
    <div className="lib-scroll"><table className="lib-table val-table val-heat"><thead><tr><th>WACC / g</th>{data.gridShifts.map(g=><th key={g}>g {shift(g)}</th>)}</tr></thead>
      <tbody>{c.waccGrid.map((row,i)=><tr key={i}><td>WACC {shift(data.gridShifts[i])}</td>{row.map((u,j)=><td key={j} className="num" style={{background:colour(u),fontWeight:i===2&&j===2?700:400}}>{signed(u,0)}</td>)}</tr>)}</tbody></table></div></Card>
}

// Card shown on the brewer sheet of the Companies page.
export function ValuationCard({id,onOpen}:{id:string; onOpen:(id:string)=>void}) {
  const {data}=useModel()
  if(!data)return null
  const c=data.companies[id]
  return <Card title={`Valuation · ${BREWER_NAMES[id]}`} note={`Share price of ${longDate(data.meta.priceDate)}. ${data.meta.disclaimer} Model figures can differ from the library above because definitions differ.`}>
    {c?<div className="val-result"><strong>{money(c,c.value)}</strong><span className={tone(c.upside.kept)}>{signed(c.upside.kept,0)} against the price · {c.verdict}</span><button className="val-link" onClick={()=>onOpen(id)}>Open valuation</button></div>:<p>No DCF.</p>}
  </Card>
}
