import { useState } from 'react'
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BREWER_NAMES } from './Library'
import { Card, DASH, Header, Table, Tabs, axis, num, pct, signed, tone, tooltipStyle, useValuation, type Pair, type Valuation } from './valuationData'
import { cointegration, correlation, growth, index, ratioZ, rollingCorrelation, rsi, sma } from './signals'
import { pairStats, versusMarket, type Rates } from './valuationMath'
import { ChoiceTest, Simulator } from './Invest'
import { Candidates, Depth } from './Depth'
import { CONTINENTS } from './revenueZones'

const TABS=['Pair','Timing signals','Candidates','Invest','Test the choice','All 36 pairs','Risk','How it works'] as const

export default function LongShortPage() {
  const {data,failed}=useValuation()
  const [tab,setTab]=useState<typeof TABS[number]>('Pair')
  const [selection,setSelection]=useState<{long:string; short:string}|null>(null)
  const [picked,setPicked]=useState<string|null>(null)
  if(!data)return <main className="report"><p>{failed?'The long/short data could not load.':'Loading long/short…'}</p></main>
  const get=(id:string)=>data.assumptions.find(a=>a.id===id)!.value
  const rates:Rates={cash:get('cashRate'),borrowFee:get('borrowFee'),financingSpread:get('financingSpread')}
  const market={ret:get('marketExpectedReturn'),vol:get('marketVolatility')}
  const chosen=data.longShort.chosen
  const pairs=data.longShort.pairs
  const main=pairs.find(p=>p.long===chosen.long&&p.short===chosen.short)!
  const detail=pairs.find(p=>p.label===picked)
  const {long,short}=selection??chosen
  const stored=pairs.find(p=>p.long===long&&p.short===short)
  const opposite=stored?undefined:pairs.find(p=>p.long===short&&p.short===long)!
  // The file studies each couple once; the other direction uses the same inputs and formulas with the legs swapped.
  const current:Pair=stored??{...opposite!,long,short,label:`${BREWER_NAMES[long]} / ${BREWER_NAMES[short]}`,
    returnLong:opposite!.returnShort,returnShort:opposite!.returnLong,volLong:opposite!.volShort,volShort:opposite!.volLong,upsideLong:opposite!.upsideShort,upsideShort:opposite!.upsideLong}
  return <main className="report">
    <Header data={data} eyebrow="Pair trade · brewers" title="Long/Short"/>
    <Tabs value={tab} items={TABS} onChange={setTab}/>
    {tab==='Pair'&&<>
      <Picker data={data} long={long} short={short} onChange={setSelection}/>
      <MarketSensitivity data={data} long={long} short={short}/>
      {current===main?<Chosen data={data} pair={main} rates={rates} market={market}/>:<Other data={data} pair={current} reversed={!stored} rates={rates} market={market}/>}
    </>}
    {tab==='Candidates'&&<>
      <Candidates data={data} pairs={pairs} rates={rates} picked={current.label} onPick={p=>setSelection({long:p.long,short:p.short})}/>
      <Depth key={current.label} data={data} pair={current} rates={rates} market={market}/>
    </>}
    {tab==='Invest'&&<>
      <Picker data={data} long={long} short={short} onChange={setSelection}/>
      {current!==main&&<p className="lib-note val-neg">This is not the recommended pair.</p>}
      <Simulator key={current.label} data={data} pair={current} rates={rates} market={market}/>
    </>}
    {tab==='Test the choice'&&<ChoiceTest data={data} rates={rates} onSimulate={v=>{setSelection(v);setTab('Invest')}}/>}
    {tab==='All 36 pairs'&&<>
      {detail&&<PairDetail key={detail.label} pair={detail} rates={rates} market={market} onClose={()=>setPicked(null)}/>}
      <AllPairs pairs={pairs} funnel={data.longShort.funnel} picked={picked} onPick={label=>{setPicked(label);window.scrollTo({top:0,behavior:'smooth'})}}/></>}
    {tab==='Timing signals'&&<>
      <Picker data={data} long={long} short={short} onChange={setSelection}/>
      <Signals data={data} long={long} short={short}/></>}
    {tab==='Risk'&&<Risk data={data}/>}
    {tab==='How it works'&&<><Card title="The basics"><dl className="lib-dl">{data.longShort.theory.map(t=><div key={t.title}><dt>{t.title}</dt><dd>{t.text}</dd></div>)}</dl></Card><Funnel funnel={data.longShort.funnel}/></>}
  </main>
}

function Picker({data,long,short,onChange}:{data:Valuation; long:string; short:string; onChange:(v:{long:string; short:string})=>void}) {
  const select=(label:string,value:string,set:(id:string)=>void)=><label className="map-select-label">{label}<select aria-label={label} value={value} onChange={e=>set(e.target.value)}>
    {Object.keys(data.companies).map(id=><option key={id} value={id}>{BREWER_NAMES[id]}</option>)}
    {data.withoutDcf.map(id=><option key={id} value={id} disabled>{BREWER_NAMES[id]} (no DCF)</option>)}</select></label>
  return <Card title="Choose your pair" note="Picking the same company twice swaps the two legs. Brewers without a DCF cannot be paired.">
    <div className="val-picker">
      {select('Long (buy)',long,id=>onChange({long:id,short:id===short?long:short}))}
      {select('Short (sell)',short,id=>onChange({short:id,long:id===long?short:long}))}
      <button className="val-link" onClick={()=>onChange({long:short,short:long})}>Swap</button>
      <button className="val-link" onClick={()=>onChange(data.longShort.chosen)}>Back to the recommended pair</button>
    </div></Card>
}

// Any pair other than the recommended one: the selection tests of the funnel, then the live figures.
function Other({data,pair:p,reversed,rates,market}:{data:Valuation; pair:Pair; reversed:boolean; rates:Rates; market:{ret:number; vol:number}}) {
  const limit=(id:string)=>data.assumptions.find(a=>a.id===id)!.value
  const tests:[string,boolean,string][]=[
    ['Long is undervalued and short is overvalued',p.underOver,`${signed(p.upsideLong)} / ${signed(p.upsideShort)}`],
    [`Sign holds in at least ${limit('minVariants')} of 12 DCF variants`,p.variantsAgreeing>=limit('minVariants'),`${p.variantsAgreeing} of 12`],
    ['Positive Sharpe ratio',p.sharpe5050>0,num(p.sharpe5050,2)],
  ]
  return <>
    <section className={`content-card lib-block ${reversed||!p.eligible?'val-weak':''}`}>
      <div className="card-label">{reversed?'Against the model':p.eligible?'Eligible pair':'Not eligible'}</div>
      {reversed?<p>This is the opposite of the direction the model studies: you buy the company with the lower upside and sell the one with the higher upside. The figures below only swap the two legs. The selection tests and the ten-year record are not available for this direction.</p>
        :<><Table head={['Selection test','Result','Value']} rows={tests.map(([name,ok,value])=>[name,<span className={ok?'val-pos':'val-neg'}>{ok?'Passed':'Failed'}</span>,value])}/>
          {!p.eligible&&tests.every(t=>t[1])&&<p>It passes these three tests but the two businesses are not comparable enough.</p>}
          <p className="lib-note">Past ten years: {signed(p.pastAnnualReturn)} a year. This is not the recommended pair.</p></>}
    </section>
    <PairDetail key={p.label} pair={p} rates={rates} market={market}/>
  </>
}

function Funnel({funnel}:{funnel:{step:string; pairs:number}[]}) {
  return <Card title="Selection funnel"><div className="val-funnel">{funnel.map(f=><div key={f.step}><span>{f.step}</span><b style={{width:`${f.pairs/funnel[0].pairs*100}%`}}/><strong>{f.pairs}</strong></div>)}</div></Card>
}

type Column=[string,(p:Pair)=>number|string,(p:Pair)=>React.ReactNode]
const COLUMNS:Column[]=[
  ['Pair (long / short)',p=>p.label,p=>p.label],['Under/over',p=>Number(p.underOver),p=>p.underOver?'yes':'no'],['Upside long',p=>p.upsideLong,p=>signed(p.upsideLong)],['Upside short',p=>p.upsideShort,p=>signed(p.upsideShort)],
  ['Variants',p=>p.variantsAgreeing,p=>p.variantsAgreeing],['Corr.',p=>p.correlation,p=>num(p.correlation,2)],['Return',p=>p.return5050,p=><span className={tone(p.return5050)}>{pct(p.return5050)}</span>],['Volatility',p=>p.vol5050,p=>pct(p.vol5050)],
  ['Sharpe',p=>p.sharpe5050,p=>num(p.sharpe5050,2)],['Best long %',p=>p.bestLongWeight,p=>pct(p.bestLongWeight,0)],['Past p.a.',p=>p.pastAnnualReturn,p=><span className={tone(p.pastAnnualReturn)}>{signed(p.pastAnnualReturn)}</span>],['Eligible',p=>Number(p.eligible),p=>p.eligible?'yes':'no'],
]

function AllPairs({pairs,funnel,picked,onPick}:{pairs:Pair[]; funnel:{step:string; pairs:number}[]; picked:string|null; onPick:(label:string)=>void}) {
  const [eligible,setEligible]=useState(false), [underOver,setUnderOver]=useState(false)
  const [sort,setSort]=useState<{column:number; down:boolean}>({column:8,down:true})
  const get=COLUMNS[sort.column][1]
  const rows=pairs.filter(p=>(!eligible||p.eligible)&&(!underOver||p.underOver)).sort((a,b)=>{
    const x=get(a), y=get(b), order=typeof x==='string'?x.localeCompare(String(y)):x-Number(y)
    return sort.down?-order:order
  })
  return <>
    <Card title={`Pairs · ${rows.length} shown · 50/50, no leverage`} note="Click a pair for its detail. Click a column title to sort. Highlighted rows are eligible.">
      <div className="val-filters"><label><input type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)}/> Eligible only</label><label><input type="checkbox" checked={underOver} onChange={e=>setUnderOver(e.target.checked)}/> Long undervalued, short overvalued</label></div>
      <div className="lib-scroll"><table className="lib-table val-table"><thead><tr>{COLUMNS.map(([title],i)=><th key={title} aria-sort={sort.column===i?(sort.down?'descending':'ascending'):'none'}><button onClick={()=>setSort(s=>({column:i,down:s.column===i?!s.down:i>0}))}>{title}{sort.column===i?(sort.down?' ↓':' ↑'):''}</button></th>)}</tr></thead>
        <tbody>{rows.map(p=><tr key={p.label} className={`${p.eligible?'val-eligible':''} ${p.label===picked?'val-picked':''}`}>{COLUMNS.map(([title,,show],i)=><td key={title} className={i?'num':''}>{i?show(p):<button className="val-link" onClick={()=>onPick(p.label)}>{p.label}</button>}</td>)}</tr>)}</tbody></table></div>
    </Card>
    <Funnel funnel={funnel}/>
  </>
}

function PairDetail({pair,rates,market,onClose}:{pair:Pair; rates:Rates; market:{ret:number; vol:number}; onClose?:()=>void}) {
  const [share,setShare]=useState(.5), [leverage,setLeverage]=useState(1)
  const s=pairStats(pair,share,leverage,rates), m=versusMarket(pair,share,rates,market)
  const curve=Array.from({length:21},(_,i)=>{const x=pairStats(pair,i/20,leverage,rates);return {share:i*5,ret:x.expectedReturn*100,vol:x.volatility*100,sharpe:x.sharpe}})
  const chart=(title:string,key:'ret'|'vol'|'sharpe',color:string)=><div className="val-mini"><span>{title}</span><ResponsiveContainer width="100%" height={160}><LineChart data={curve} margin={{left:-18,right:8}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="share" type="number" domain={[0,100]} {...axis} tickFormatter={v=>`${v}%`}/><YAxis {...axis}/>
    <Tooltip contentStyle={tooltipStyle} formatter={v=>Number(v).toFixed(2)} labelFormatter={v=>`Short share ${v}%`}/><ReferenceLine x={share*100} stroke="var(--muted)" strokeDasharray="3 3"/><Line dataKey={key} name={title} stroke={color} dot={false} strokeWidth={2} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
  return <Card title={`${pair.label} · long ${BREWER_NAMES[pair.long]}, short ${BREWER_NAMES[pair.short]}`} note="Model outputs: they hold only if the retained values are right.">
    {onClose&&<button className="val-link val-close" onClick={onClose}>Close</button>}
    <label className="val-slider"><span>Short share: <strong>{pct(share,0)}</strong> (long {pct(1-share,0)})</span><input type="range" aria-label="Short share" min={0} max={1} step={.05} value={share} onChange={e=>setShare(Number(e.target.value))}/></label>
    <label className="val-slider"><span>Leverage: <strong>{leverage}x</strong></span><input type="range" aria-label="Leverage" min={1} max={3} step={.25} value={leverage} onChange={e=>setLeverage(Number(e.target.value))}/></label>
    <div className="metrics-grid val-metrics">{[['Expected return',pct(s.expectedReturn)],['Volatility',pct(s.volatility)],['Sharpe',num(s.sharpe,2)],['Correlation',num(pair.correlation,2)]].map(([k,v])=><div className="metric" key={k}><div className="metric-label">{k}</div><div className="metric-value">{v}</div></div>)}</div>
    <div className="val-minis">{chart('Expected return (%)','ret','#dfa654')}{chart('Volatility (%)','vol','#c77f72')}{chart('Sharpe','sharpe','#73a88b')}</div>
    <Table head={['Against the market (no leverage slider)','Size (× capital)','Return','Volatility','Market return','Market volatility']} rows={[
      ['Same risk as the market',`${num(m.sizeVol,2)}x`,pct(m.returnAtMarketVol),pct(market.vol),pct(market.ret),pct(market.vol)],
      ['Same return as the market',m.sizeReturn===null||m.sizeReturn>3?'not reachable':`${num(m.sizeReturn,2)}x`,pct(market.ret),m.sizeReturn===null||m.sizeReturn>3?DASH:pct(m.volAtMarketReturn),pct(market.ret),pct(market.vol)]]}/>
  </Card>
}

const PARTS:Record<string,string>={cashInterest:'Interest on cash',marketRiskPremia:'Market risk premia',valuationCorrection:'Valuation correction',borrowFee:'Borrow fee'}

function Chosen({data,pair,rates,market}:{data:Valuation; pair:Pair; rates:Rates; market:{ret:number; vol:number}}) {
  const c=data.longShort.chosen
  const eur=(v:number)=>num(v)
  const path=c.spreadPath.map(p=>({months:p.months,expected:p.expectedGainAboveCash*100,band:[p.minusOneSigma*100,p.plusOneSigma*100]}))
  const names=Object.keys(c.backtest.series)
  const history=c.backtest.months.map((m,i)=>Object.fromEntries([['month',m],...names.map(n=>[n,c.backtest.series[n][i]])]))
  const colours=['#dfa654','#73a88b','#c77f72','#8fa9c9']
  return <>
    <section className="val-verdict">
      <article className="content-card"><div className="card-label">Recommendation</div><h2>Long {BREWER_NAMES[c.long]}, short {BREWER_NAMES[c.short]}</h2><p>{pct(c.longWeight,0)} / {pct(c.shortWeight,0)}, no leverage · expected return {pct(pair.return5050)} · volatility {pct(pair.vol5050)} · Sharpe {num(pair.sharpe5050,2)}</p><ul>{c.thesis.map(t=><li key={t}>{t}</li>)}</ul></article>
      <article className="content-card val-weak"><div className="card-label">Weak points</div><h2>Read before trusting it</h2><ul>{c.weaknesses.map(t=><li key={t}>{t}</li>)}</ul></article>
    </section>
    <PairDetail pair={pair} rates={rates} market={market}/>
    <Card title="Four portfolios" note="Size is long plus short as a multiple of capital. Try them in the Invest tab."><Table head={['Criterion','Long','Short','Total size','Expected return','Volatility','Sharpe']} rows={c.portfolios.map(r=>[r.name,pct(r.longShare,0),pct(1-r.longShare,0),`${num(r.size,2)}x`,pct(r.expectedReturn),pct(r.volatility),num(r.sharpe,2)])}/></Card>
    <Card title="Choice of ratio"><Table head={['Construction','Long','Short','Net exposure','Net beta','Expected return','Volatility','Sharpe','Past worst fall']} rows={c.ratios.map(r=>[r.name,pct(r.long,0),pct(r.short,0),signed(r.netExposure,0),num(r.netBeta,2),pct(r.expectedReturn),pct(r.volatility),num(r.sharpe,2),pct(r.pastWorstFall,0)])}/></Card>
    <Card title="Where the expected return comes from" note="The valuation correction is the bet that the retained values are right."><div className="val-funnel">{Object.entries(c.returnDecomposition).map(([k,v])=><div key={k}><span>{PARTS[k]??k}</span><b className={v<0?'neg':''} style={{width:`${Math.max(1,Math.abs(v)*600)}%`}}/><strong>{signed(v)}</strong></div>)}</div></Card>
    <Card title="Leverage" note="Leverage raises return and risk together and lowers the Sharpe ratio. A short position has no ceiling on losses.">
      <Table head={['Size','Gross exposure','Expected return','Volatility','Sharpe','Past worst fall','Loss if spread moves 10%','Short rise triggering a margin call']} rows={c.leverage.map(l=>[`${l.size}x`,`${num(l.grossExposure,2)}x`,pct(l.expectedReturn),pct(l.volatility),num(l.sharpe,2),pct(l.pastWorstFall,0),pct(l.lossIfSpreadMoves10),signed(l.shortRiseForMarginCall,0)])}/></Card>
    <Card title="Market comparison (stored model outputs)"><Table head={['Scenario','Size (× capital)','Long','Short','Return','Volatility','Market return','Market volatility']} rows={c.marketComparison.leveraged.map(r=>[r.scenario,r.size===null?'not reachable':`${num(r.size,2)}x`,pct(r.long,0),pct(r.short,0),pct(r.expectedReturn),pct(r.volatility),pct(r.marketReturn),pct(r.marketVolatility)])}/></Card>
    <Card title="Positions for EUR 100,000"><Table head={['Leg','Shares','Price (EUR)','Value (EUR)']} rows={c.positions.map(p=>[p.leg,num(p.shares),num(p.priceEur,2),num(p.valueEur)])}/></Card>
    <Card title="Gain or loss in EUR (before financing and borrow costs)">
      <Table head={['Short stock \\ Long stock',...c.payoffMatrixEur.moves.map(m=>signed(m,0))]} rows={c.payoffMatrixEur.values.map((row,i)=>[signed(c.payoffMatrixEur.moves[i],0),...row.map(v=><span className={tone(v)}>{eur(v)}</span>)])}/></Card>
    <Card title="Expected path of the spread above cash (%)" note="Band: one standard deviation each side.">
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={path} margin={{left:-14}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="months" {...axis}/><YAxis {...axis}/><Tooltip contentStyle={tooltipStyle} labelFormatter={m=>`Month ${m}`} formatter={v=>Array.isArray(v)?v.map(x=>Number(x).toFixed(1)).join(' to '):Number(v).toFixed(1)}/>
        <Area isAnimationActive={false} dataKey="band" name="±1 standard deviation" stroke="none" fill="#dfa654" fillOpacity={.18}/><Area isAnimationActive={false} dataKey="expected" name="Expected gain" stroke="#dfa654" strokeWidth={2} fill="none"/><ReferenceLine y={0} stroke="var(--muted)"/></AreaChart></ResponsiveContainer></div>
      <Table head={['Months','Expected gain above cash','−1 s.d.','+1 s.d.','Probability below cash']} rows={c.spreadPath.map(p=>[p.months,signed(p.expectedGainAboveCash),signed(p.minusOneSigma),signed(p.plusOneSigma),pct(p.probabilityBelowCash,0)])}/></Card>
    <Card title="Ten years of history" note={`Past performance is not a forecast.${pair.pastAnnualReturn<0?' The pair lost money over this period.':''}`}>
      <div className="chart val-history"><ResponsiveContainer width="100%" height="100%"><LineChart data={history} margin={{left:-14}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="month" {...axis} minTickGap={40}/><YAxis {...axis}/><Tooltip contentStyle={tooltipStyle} formatter={v=>Number(v).toFixed(2)}/><Legend wrapperStyle={{fontSize:11}}/>
        {names.map((n,i)=><Line key={n} dataKey={n} name={n==='market'?'STOXX Europe 600':n.split('/').map(id=>BREWER_NAMES[id]).join(' / ')} stroke={colours[i%4]} dot={false} strokeWidth={1.6} isAnimationActive={false}/>)}</LineChart></ResponsiveContainer></div></Card>
    <Card title="Risk plan"><Table wrap head={['Risk','Warning sign','Response']} rows={c.risks.map(r=>[r.risk,r.warning,r.response])}/></Card>
  </>
}

function Risk({data}:{data:Valuation}) {
  const {ids,matrix}=data.statistics.correlation
  const name=(id:string)=>data.statistics.summary[id].name
  const ranking=Object.values(data.statistics.summary).sort((a,b)=>b.returnOverDrawdown-a.returnOverDrawdown)
  return <>
    <Card title="Correlation of monthly returns"><div className="lib-scroll"><table className="lib-table val-table val-heat val-matrix"><thead><tr><th/>{ids.map(i=><th key={i}><span>{name(i)}</span></th>)}</tr></thead>
      <tbody>{ids.map((id,r)=><tr key={id}><td>{name(id)}</td>{matrix[r].map((v,k)=><td key={k} className="num" style={{background:`color-mix(in srgb, ${v>=0?'var(--amber)':'var(--negative)'} ${Math.abs(v)*65}%, transparent)`}}>{v.toFixed(2)}</td>)}</tr>)}</tbody></table></div></Card>
    <Card title="Return against the worst drawdown · ten years, in EUR"><Table head={['Name','Mean return','Compound return','Volatility','Max drawdown','Return / drawdown','Return / volatility','Beta']}
      rows={ranking.map(s=>[s.name,<span className={tone(s.meanAnnualReturn)}>{pct(s.meanAnnualReturn)}</span>,pct(s.compoundAnnualReturn),pct(s.volatility),pct(s.maxDrawdown,0),num(s.returnOverDrawdown,2),num(s.returnOverVolatility,2),num(s.betaVsMarket,2)])}/></Card>
  </>
}

const flag=(ok:boolean|null,yes:string,no:string)=>ok===null?'–':<span className={ok?'val-pos':'val-neg'}>{ok?yes:no}</span>

// Timing and trend indicators for the chosen long and short stocks, from monthly data only.
function Signals({data,long,short}:{data:Valuation; long:string; short:string}) {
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
      <Table wrap head={['Test','Result','Reading']} rows={[['Correlation of monthly returns',num(corr,2),flag(corr>=data.assumptions.find(a=>a.id==='minCorrelation')!.value,'Above the 0.45 threshold','Below the 0.45 threshold')],
        ['Cointegration (test statistic, 5% limit about −3.4)',num(co.t,2),flag(co.cointegrated,'Spread tends to come back','No stable spread shown')],['Hedge ratio (log long on log short)',num(co.beta,2),'Size of the short leg that best offsets the long']]}/>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={roll} margin={{left:-14}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="month" {...axis} minTickGap={50}/><YAxis {...axis} domain={[-0.2,1]}/><Tooltip contentStyle={tooltipStyle} formatter={v=>Number(v).toFixed(2)}/><Line dataKey="corr" name="36-month correlation" stroke="#73a88b" dot={false} strokeWidth={2} connectNulls={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div></Card>
    <Card title="Relative strength, trend and momentum" note="Relative strength: 12-month return minus the market's. Trend: the index against its 10-month average (about the usual 200-day line) and the 3-month average against the 10-month one (a monthly stand-in for the 50/200-day cross). RSI is on 14 months, not 14 days.">
      <Table wrap head={['Stock','12-month return','Relative strength','','Vs 10-month average','Trend','3 vs 10-month cross','RSI (14 months)','RSI reading']} rows={[leg(long,iL,true),leg(short,iS,false)]}/></Card>
    <Card title="Not available in this file">
      <ul className="lib-list"><li><strong>Piotroski F-Score and Altman Z-Score</strong>: they need full income statements and balance sheets (working capital, retained earnings, total assets, liabilities). The file has revenue, EBITDA, free cash flow and net debt only, so I did not compute them rather than guess.</li>
        <li><strong>Volume and OBV</strong>: no trading volumes are stored.</li>
        <li><strong>Daily moving averages</strong>: only monthly returns are stored, so the 50 and 200-day lines are approximated above.</li></ul></Card>
  </>
}

// Market sensitivities of the pair: four market scenarios (full weight) and a shock to the beer market of one continent.
function MarketSensitivity({data,long,short}:{data:Valuation; long:string; short:string}) {
  const [zone,setZone]=useState<string>('Asia')
  const [shock,setShock]=useState(-0.1)
  const zs=data.zoneShares, td=data.teamDcf.companies
  const L=BREWER_NAMES[long], S=BREWER_NAMES[short]
  const up=(id:string)=>data.companies[id].valuation.final.upside
  // First-order effect of a permanent change of the beer market of a continent on the equity value:
  // revenue share in the zone x change x (enterprise value / equity value). Margins and debt stay as they are.
  const hit=(id:string,z:string,x:number)=>(zs[id]?.shares[z]??0)*x*td[id].evOverEquity
  const zones=CONTINENTS.filter(c=>c!=='Antarctica'&&((zs[long]?.shares[c]??0)>0.02||(zs[short]?.shares[c]??0)>0.02))
  const pairEffect=(z:string,x:number)=>0.5*hit(long,z,x)-0.5*hit(short,z,x)
  const dl=hit(long,zone,shock), ds=hit(short,zone,shock)
  const exposed=zones.map(c=>({c,gap:(zs[long]?.shares[c]??0)-(zs[short]?.shares[c]??0)}))
  const worst=[...zones].sort((a,b)=>pairEffect(a,-0.1)-pairEffect(b,-0.1))[0]
  return <Card title="Market sensitivities · how the pair behaves" note="Scenarios come from the market model (all weight on one scenario, team DCF re-run). Zone shocks are a first-order estimate: revenue share in the zone × change in that beer market × enterprise value / equity value, 50/50 weights, margins and debt unchanged.">
    <Table head={['Market scenario',`${L} (long) upside`,`${S} (short) upside`,'Spread (long − short)','Pair still works?']} rows={data.marketSensitivity.scenarios.map(sc=>{const a=sc.upside[long],b=sc.upside[short];return [sc.name,<span className={tone(a)}>{signed(a)}</span>,<span className={tone(b)}>{signed(b)}</span>,signed(a-b),a>b&&b<0?'yes':a>b?'spread holds, short no longer overvalued':'no']})}/>
    <h3 className="lib-sub">Where each leg earns its revenue (share by continent)</h3>
    <Table head={['Continent',`${L} (long)`,`${S} (short)`,'Net exposure of the pair','50/50 pair effect of −10% in this beer market','…and of +10%']} rows={exposed.map(({c,gap})=>[c,pct(zs[long]?.shares[c]??0,0),pct(zs[short]?.shares[c]??0,0),<span className={gap>0?'val-pos':gap<0?'val-neg':''}>{gap>0?'net long':gap<0?'net short':'neutral'} ({signed(gap,0)})</span>,<span className={tone(pairEffect(c,-0.1))}>{signed(pairEffect(c,-0.1),1)}</span>,<span className={tone(pairEffect(c,0.1))}>{signed(pairEffect(c,0.1),1)}</span>])}/>
    <p className="lib-note">{worst?`The zone where a fall hurts the pair most is ${worst}: −10% in its beer market moves the pair by ${signed(pairEffect(worst,-0.1))} of capital. `:''}Where the long earns more than the short, the pair is long that zone; where the short earns more, a fall there helps the pair.</p>
    <div className="val-controls" style={{display:'flex',gap:'1rem',flexWrap:'wrap',alignItems:'center',margin:'0.75rem 0'}}>
      <label>Zone <select value={zone} onChange={e=>setZone(e.target.value)}>{zones.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
      <label>Change of the beer market in this zone <input type="range" min={-0.3} max={0.3} step={0.05} value={shock} onChange={e=>setShock(Number(e.target.value))}/> <strong>{signed(shock,0)}</strong></label>
    </div>
    <Table head={['','Revenue in the zone','Effect on value','Upside before','Upside after']} rows={[[`${L} (long)`,pct(zs[long]?.shares[zone]??0,0),<span className={tone(dl)}>{signed(dl)}</span>,signed(up(long)),signed((1+up(long))*(1+dl)-1)],[`${S} (short)`,pct(zs[short]?.shares[zone]??0,0),<span className={tone(ds)}>{signed(ds)}</span>,signed(up(short)),signed((1+up(short))*(1+ds)-1)],['Pair, 50/50 on capital','','',signed(0.5*up(long)-0.5*up(short)),<strong className={tone(pairEffect(zone,shock))}>{signed(0.5*up(long)-0.5*up(short)+pairEffect(zone,shock))}</strong>]]}/>
  </Card>
}
