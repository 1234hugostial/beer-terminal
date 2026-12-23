import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BREWER_NAMES } from './Library'
import { Card, Header, Metrics, Table, Tabs, axis, num, pct, points, signed, tone, tooltipStyle, useModel, type Model, type Pair } from './valuationData'
import { cointegration, correlation, growth, index, ratioZ, rollingCorrelation, rsi, sma } from './signals'
import { pairStats } from './valuationMath'
import { Simulator } from './Invest'
import { WhatIf } from './WhatIf'

const TABS=['Pair','What if','All pairs','Timing signals','Invest','Risk','How it works'] as const
const RATIOS=[0,.2,.3,.4,.5,.6]
const split=(short:number)=>short?`${Math.round((1-short)*100)} / ${Math.round(short*100)}`:'Buy only'

export default function LongShortPage() {
  const {data,failed}=useModel()
  const [tab,setTab]=useState<typeof TABS[number]>('Pair')
  const [label,setLabel]=useState<string|null>(null)
  if(!data)return <main className="report"><p>{failed?'The long/short data could not load.':'Loading long/short…'}</p></main>
  const main=data.pairs.find(p=>p.long===data.chosen.long&&p.short===data.chosen.short)!
  const pair=data.pairs.find(p=>p.label===label)??main
  const picker=<Picker data={data} pair={pair} main={main} onChange={setLabel}/>
  return <main className="report">
    <Header data={data} eyebrow="Pair trade · brewers" title="Long/Short"/>
    <Tabs value={tab} items={TABS} onChange={setTab}/>
    {tab==='Pair'&&<>{picker}{pair===main&&<Story data={data} pair={pair}/>}<PairDetail key={pair.label} data={data} pair={pair}/>{pair===main?<Tests data={data}/>:<Logic data={data} pair={pair}/>}</>}
    {tab==='What if'&&<WhatIf data={data}/>}
    {tab==='All pairs'&&<AllPairs data={data} main={main} onPick={l=>{setLabel(l);setTab('Pair');window.scrollTo({top:0,behavior:'smooth'})}}/>}
    {tab==='Timing signals'&&<>{picker}<Signals data={data} long={pair.long} short={pair.short}/></>}
    {tab==='Invest'&&<>{picker}<Simulator key={pair.label} data={data} pair={pair}/></>}
    {tab==='Risk'&&<Risk data={data}/>}
    {tab==='How it works'&&<Theory/>}
  </main>
}

function Picker({data,pair,main,onChange}:{data:Model; pair:Pair; main:Pair; onChange:(label:string|null)=>void}) {
  return <Card title="Choose a pair (buy / sell)" note="The company with the higher value against its price is always the one we buy.">
    <div className="val-picker"><label className="map-select-label">Pair<select aria-label="Pair" value={pair.label} onChange={e=>onChange(e.target.value)}>{data.pairs.map(p=><option key={p.label} value={p.label}>{p.label}{p===main?' (our pair)':''}</option>)}</select></label>
      {pair!==main&&<button className="val-link" onClick={()=>onChange(null)}>Back to our pair</button>}</div></Card>
}

function Story({data,pair}:{data:Model; pair:Pair}) {
  const c=data.chosen
  return <section className="val-verdict">
    <article className="content-card"><div className="card-label">Our pair</div><h2>Buy {BREWER_NAMES[c.long]}, sell {BREWER_NAMES[c.short]}</h2><p>50 / 50, no leverage · gap {num(pair.gap)} points · expected return {pct(pair.return5050)} over 12 months · volatility {pct(pair.vol5050,0)} · Sharpe {num(pair.sharpe5050,2)}</p><ul>{c.story.map(t=><li key={t}>{t}</li>)}</ul></article>
    <article className="content-card val-weak"><div className="card-label">Weak points</div><h2>Read before trusting it</h2><ul>{c.weaknesses.map(t=><li key={t}>{t}</li>)}</ul></article>
  </section>
}

function PairDetail({data,pair}:{data:Model; pair:Pair}) {
  const rates=data.rates
  const [share,setShare]=useState(.5)
  const s=pairStats(pair,share,rates)
  const curve=Array.from({length:21},(_,i)=>{const x=pairStats(pair,i/20,rates);return {share:i*5,ret:x.expectedReturn*100,vol:x.volatility*100,sharpe:x.sharpe}})
  const chart=(title:string,key:'ret'|'vol'|'sharpe',color:string)=><div className="val-mini"><span>{title}</span><ResponsiveContainer width="100%" height={160}><LineChart data={curve} margin={{left:-18,right:8}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="share" type="number" domain={[0,100]} {...axis} tickFormatter={v=>`${v}%`}/><YAxis {...axis}/>
    <Tooltip contentStyle={tooltipStyle} formatter={v=>Number(v).toFixed(2)} labelFormatter={v=>`Sold: ${v}%`}/><ReferenceLine x={share*100} stroke="var(--muted)" strokeDasharray="3 3"/><Line dataKey={key} name={title} stroke={color} dot={false} strokeWidth={2} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
  const table=RATIOS.map(x=>({x,...pairStats(pair,x,rates)}))
  return <Card title={`Quantities · buy ${BREWER_NAMES[pair.long]}, sell ${BREWER_NAMES[pair.short]}`} note="No leverage: bought plus sold is always 100% of the capital. Return = half of the gap to our value closes in 12 months, average of the four market scenarios, plus dividends, plus 2.75% on cash, less 0.9% to borrow the shares we sell.">
    <label className="val-slider"><span>Sold: <strong>{pct(share,0)}</strong> (bought {pct(1-share,0)})</span><input type="range" aria-label="Part sold" min={0} max={1} step={.05} value={share} onChange={e=>setShare(Number(e.target.value))}/></label>
    <Metrics items={[['Expected return',pct(s.expectedReturn),tone(s.expectedReturn)],['Volatility',pct(s.volatility)],['Sharpe',num(s.sharpe,2)],['Correlation, 5 years',num(pair.correlation,2)]]}/>
    <div className="val-minis">{chart('Expected return (%)','ret','#dfa654')}{chart('Volatility (%)','vol','#c77f72')}{chart('Sharpe','sharpe','#73a88b')}</div>
    <Table head={['Bought / sold',...table.map(t=>split(t.x))]} rows={[['Expected return',...table.map(t=>pct(t.expectedReturn))],['Volatility',...table.map(t=>pct(t.volatility))],['Sharpe',...table.map(t=>num(t.sharpe,2))]]}/>
  </Card>
}

function Tests({data}:{data:Model}) {
  const c=data.chosen, bars=c.scenarios.map(s=>({name:s.name,gap:s.gap}))
  const Points=({v}:{v:number})=><span className={tone(v)}>{points(v)}</span>
  return <>
    <Card title="The gap in our four market scenarios (points)">
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={bars} margin={{left:-14}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="name" {...axis} interval={0}/><YAxis {...axis}/><Tooltip contentStyle={tooltipStyle} formatter={v=>`${points(Number(v))} points`}/><ReferenceLine y={0} stroke="var(--text)"/><Bar dataKey="gap" name="Gap" isAnimationActive={false}>{bars.map(b=><Cell key={b.name} fill={b.gap<0?'#c77f72':'#73a88b'}/>)}</Bar></BarChart></ResponsiveContainer></div>
      <Table head={['Scenario','Weight',BREWER_NAMES[c.long],BREWER_NAMES[c.short],'Gap (points)','Return at 50 / 50']} rows={c.scenarios.map(s=>[s.name,pct(s.weight,0),signed(s.long,0),signed(s.short,0),<Points v={s.gap}/>,pct(s.ret)])}/></Card>
    <Card title="America and Europe: best and worst cases" note="Beer volumes 2 points a year faster or slower than our base scenario. Return at 50 / 50 if the case is true.">
      <Table head={['Case','Gap (points)','Our DCF alone','Return']} rows={c.cases.map(s=>[s.name,<Points v={s.gap}/>,<Points v={s.dcfGap}/>,pct(s.ret)])}/></Card>
    <Card title="What can prove us wrong" note={`Base gap: ${num(c.scenarios[0].gap)} points. The multiples do not move with our assumptions, so the gap we keep moves half as much as the DCF gap.`}>
      <Table wrap head={['Test','Gap left','Our DCF alone','Why','What to watch']} rows={c.risks.map(r=>[r.test,<Points v={r.gap}/>,<Points v={r.dcfGap}/>,r.why,r.watch])}/></Card>
    <Card title="How fast must the gap close?" note="Closing half of the gap in 12 months is our assumption, not a fact.">
      <Table head={['Part of the gap closed in 12 months',...c.speed.map(s=>pct(s.closed,0))]} rows={[['Return at 50 / 50',...c.speed.map(s=>pct(s.ret))]]}/></Card>
  </>
}

function Logic({data,pair:p}:{data:Model; pair:Pair}) {
  return <Card title={`Does this pair make sense? ${p.logic} of 8`} note="Our three rules: beer is at least 67% of sales for both, at least 20% of sales in common regions, and one company is at most three times the size of the other.">
    <Metrics items={[['Lowest beer share',pct(p.beerMin,0)],['Common regions',pct(p.common,0)],['Size ratio',`${num(p.sizeRatio,1)}x`],['Three rules',p.rules?'Passed':'Failed',p.rules?'val-pos':'val-neg']]}/>
    <Table head={['Test','Result']} rows={data.logicTests.map((t,i)=>[t,<span className={p.logicTests[i]?'val-pos':'val-neg'}>{p.logicTests[i]?'Yes':'No'}</span>])}/></Card>
}

type Column=[string,(p:Pair)=>number|string,(p:Pair)=>React.ReactNode]
const COLUMNS:Column[]=[
  ['Buy / sell',p=>p.label,p=>p.label],['Gap (points)',p=>p.gap,p=>num(p.gap)],['Return 50/50',p=>p.return5050,p=><span className={tone(p.return5050)}>{pct(p.return5050)}</span>],['Volatility',p=>p.vol5050,p=>pct(p.vol5050)],['Sharpe',p=>p.sharpe5050,p=>num(p.sharpe5050,2)],
  ['Best split',p=>p.bestShort,p=>split(p.bestShort)],['Best Sharpe',p=>p.bestSharpe,p=>num(p.bestSharpe,2)],['Correlation',p=>p.correlation,p=>num(p.correlation,2)],['Common regions',p=>p.common,p=>pct(p.common,0)],['Size ratio',p=>p.sizeRatio,p=>`${num(p.sizeRatio,1)}x`],['Three rules',p=>Number(p.rules),p=>p.rules?'yes':'no'],['Logic /8',p=>p.logic,p=>p.logic],
]

function AllPairs({data,main,onPick}:{data:Model; main:Pair; onPick:(label:string)=>void}) {
  const [rules,setRules]=useState(false)
  const [sort,setSort]=useState<{column:number; down:boolean}>({column:4,down:true})
  const get=COLUMNS[sort.column][1]
  const rows=data.pairs.filter(p=>!rules||p.rules).sort((a,b)=>{
    const x=get(a), y=get(b), order=typeof x==='string'?x.localeCompare(String(y)):x-Number(y)
    return sort.down?-order:order
  })
  return <Card title={`${rows.length} pairs · no leverage`} note="Highlighted: our pair. AB InBev is only compared with Heineken, because no other brewer is close to its size. Click a pair to see it, click a column title to sort.">
    <div className="val-filters"><label><input type="checkbox" checked={rules} onChange={e=>setRules(e.target.checked)}/> Only pairs that pass our three rules (beer, common regions, size)</label></div>
    <div className="lib-scroll"><table className="lib-table val-table"><thead><tr>{COLUMNS.map(([title],i)=><th key={title} aria-sort={sort.column===i?(sort.down?'descending':'ascending'):'none'}><button onClick={()=>setSort(s=>({column:i,down:s.column===i?!s.down:i>0}))}>{title}{sort.column===i?(sort.down?' ↓':' ↑'):''}</button></th>)}</tr></thead>
      <tbody>{rows.map(p=><tr key={p.label} className={p===main?'val-eligible':''}>{COLUMNS.map(([title,,show],i)=><td key={title} className={i?'num':''}>{i?show(p):<button className="val-link" onClick={()=>onPick(p.label)}>{p.label}</button>}</td>)}</tr>)}</tbody></table></div>
  </Card>
}

function Risk({data}:{data:Model}) {
  const {ids,correlation:matrix,risk}=data.statistics
  return <>
    <Card title="Correlation of monthly returns · five years, in EUR"><div className="lib-scroll"><table className="lib-table val-table val-heat val-matrix"><thead><tr><th/>{ids.map(i=><th key={i}><span>{risk[i].name}</span></th>)}</tr></thead>
      <tbody>{ids.map((id,r)=><tr key={id}><td>{risk[id].name}</td>{matrix[r].map((v,k)=><td key={k} className="num" style={{background:`color-mix(in srgb, ${v>=0?'var(--amber)':'var(--negative)'} ${Math.abs(v)*65}%, transparent)`}}>{v.toFixed(2)}</td>)}</tr>)}</tbody></table></div></Card>
    <Card title="Risk of each share · in EUR" note="The model uses five years. Ten years is a check."><Table head={['Name','Volatility, 5 years','Volatility, 10 years','Beta, 5 years','Beta, 10 years','Average return a year, 5 years','Worst month, 5 years','Worst fall, 10 years']}
      rows={ids.map(i=>risk[i]).map(s=>[s.name,pct(s.vol5),pct(s.vol10),num(s.beta5,2),num(s.beta10,2),<span className={tone(s.mean5)}>{pct(s.mean5)}</span>,pct(s.worstMonth5,0),pct(s.maxDrawdown10,0)])}/></Card>
  </>
}

const THEORY:[string,string][]=[
  ['What we do','We buy a share that we find too cheap and sell, for the same amount, one that is too expensive or fairly priced. We earn the change in the gap between the two.'],
  ['Why two shares','If the whole beer market or the stock market falls, the loss on one side is partly covered by the other.'],
  ['The gap','Value against price of the company we buy, minus the same figure for the company we sell, in points. The value is half our DCF, a quarter EV/EBITDA and a quarter P/E.'],
  ['The return','Half of the gap closes in 12 months, plus dividends and cash interest, less the cost of borrowing the shares we sell. We take the weighted average of four market scenarios.'],
  ['The Sharpe ratio','(return − cash rate) / volatility: how much return each unit of risk gives.'],
  ['The main danger','A cheap share can stay cheap. And a share we sell can rise without limit.'],
]
const Theory=()=><Card title="The basics"><dl className="lib-dl">{THEORY.map(([t,x])=><div key={t}><dt>{t}</dt><dd>{x}</dd></div>)}</dl></Card>

const flag=(ok:boolean|null,yes:string,no:string)=>ok===null?'–':<span className={ok?'val-pos':'val-neg'}>{ok?yes:no}</span>

// Timing and trend indicators for the chosen long and short stocks, from monthly data only.
function Signals({data,long,short}:{data:Model; long:string; short:string}) {
  // Keep only months where the long, the short and the market all have a return (some series have gaps).
  const raw=data.statistics.returns
  const keep=data.statistics.months.map((_,k)=>[long,short,'market'].every(id=>typeof raw[id]?.[k]==='number'))
  const months=data.statistics.months.filter((_,k)=>keep[k])
  const R:Record<string,number[]>={}
  for(const id of [long,short,'market']) R[id]=(raw[id]||[]).filter((_,k)=>keep[k]) as number[]
  const iL=index(R[long]), iS=index(R[short]), iM=index(R.market)
  const z=ratioZ(iL,iS), co=cointegration(iL,iS), corr=correlation(R[long],R[short])
  const roll=rollingCorrelation(R[long],R[short]).map((v,i)=>({month:months[i],corr:v}))
  const ratioSeries=z.ratio.map((v,i)=>({month:months[i],ratio:v}))
  const leg=(id:string,i:number[],isLong:boolean)=>{
    const rs=growth(i,12)-growth(iM,12), fast=sma(i,3), slow=sma(i,10), r=rsi(R[id]), last=i[i.length-1]
    return [BREWER_NAMES[id]+(isLong?' (long)':' (short)'),signed(growth(i,12)),<span className={tone(rs)}>{signed(rs)}</span>,
      flag(isLong?rs>0:rs<0,'In favour','Against'),signed(last/slow-1),
      flag(isLong?last>slow:last<slow,'In favour','Against'),flag(isLong?fast>slow:fast<slow,'In favour','Against'),num(r,0),
      flag(isLong?r<70:r>30,'Room to move','Stretched')]
  }
  return <>
    <Card title="Price ratio and its z-score" note="The ratio is long divided by short, built from the total-return index. A z-score above +2 or below −2 is often read as an entry point for a return to normal. It only helps if the pair really is stable (see below).">
      <div className="metrics-grid val-metrics">{[['Z-score, ten years',num(z.full,2)],['Z-score, last 36 months',num(z.recent,2)],['Reading',Math.abs(z.recent)>2?(z.recent>0?'Long is stretched against short':'Short is stretched against long'):'Inside ±2: no signal']].map(([k,v])=><div className="metric" key={k}><div className="metric-label">{k}</div><div className="metric-value">{v}</div></div>)}</div>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={ratioSeries} margin={{left:-14}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="month" {...axis} minTickGap={50}/><YAxis {...axis} domain={['auto','auto']}/><Tooltip contentStyle={tooltipStyle} formatter={v=>Number(v).toFixed(2)}/>
        <ReferenceLine y={z.ratio.reduce((a,b)=>a+b,0)/z.ratio.length} stroke="var(--muted)" strokeDasharray="4 4"/><Line dataKey="ratio" name="Long / short" stroke="#dfa654" dot={false} strokeWidth={2} isAnimationActive={false}/></LineChart></ResponsiveContainer></div></Card>
    <Card title="Do the two stocks move together?" note="Cointegration is a rough Engle-Granger test on ten years of monthly points. With so few points it can miss a real link, so treat it as an indication.">
      <Table wrap head={['Test','Result','Reading']} rows={[['Correlation of monthly returns',num(corr,2),flag(corr>=.45,'Above the 0.45 threshold','Below the 0.45 threshold')],
        ['Cointegration (test statistic, 5% limit about −3.4)',num(co.t,2),flag(co.cointegrated,'Spread tends to come back','No stable spread shown')],['Hedge ratio (log long on log short)',num(co.beta,2),'Size of the short leg that best offsets the long']]}/>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={roll} margin={{left:-14}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="month" {...axis} minTickGap={50}/><YAxis {...axis} domain={[-0.2,1]}/><Tooltip contentStyle={tooltipStyle} formatter={v=>Number(v).toFixed(2)}/><Line dataKey="corr" name="36-month correlation" stroke="#73a88b" dot={false} strokeWidth={2} connectNulls={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div></Card>
    <Card title="Relative strength, trend and momentum" note="Relative strength: 12-month return minus the market's. Trend: the index against its 10-month average (about the usual 200-day line) and the 3-month average against the 10-month one (a monthly stand-in for the 50/200-day cross). RSI is on 14 months, not 14 days.">
      <Table wrap head={['Stock','12-month return','Relative strength','','Vs 10-month average','Trend','3 vs 10-month cross','RSI (14 months)','RSI reading']} rows={[leg(long,iL,true),leg(short,iS,false)]}/></Card>
  </>
}

