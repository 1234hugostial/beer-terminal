import { useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BREWER_NAMES } from './Library'
import { Card, DASH, Table, axis, num, pct, signed, tone, tooltipStyle, type Pair, type Valuation } from './valuationData'
import { versusMarket, type Rates } from './valuationMath'
import { MAX_LONG_SHARE, SCENARIOS, WEIGHTINGS, bestLongShare, longAmount, marginCallRise, outlook, scenarioPnl, shortAmount, study, type Position, type Scenario, type Weighting } from './investMath'

const eur=(v:number)=>`EUR ${num(Math.round(v))}`
const gainText=(v:number)=>`${v>0?'+':v<0?'−':''}EUR ${num(Math.abs(Math.round(v)))}`
const Metric=({label,value,cls,hint}:{label:string; value:string; cls?:string; hint?:string})=><div className="metric"><div className="metric-label">{label}</div><div className={`metric-value ${cls??''}`}>{value}</div>{hint&&<small className="val-hint">{hint}</small>}</div>

export function Simulator({data,pair,rates,market}:{data:Valuation; pair:Pair; rates:Rates; market:{ret:number; vol:number}}) {
  const maintenance=data.assumptions.find(a=>a.id==='maintenanceMargin')!.value
  const [amount,setAmount]=useState('10000')
  const [longShare,setLongShare]=useState(.5), [size,setSize]=useState(1), [months,setMonths]=useState(12)
  const [moveLong,setMoveLong]=useState(0), [moveShort,setMoveShort]=useState(0)
  const capital=Math.max(0,Number(amount)||0)
  const position:Position={capital,longShare,size,months}
  const o=outlook(pair,position,rates), result=scenarioPnl(position,moveLong,moveShort,rates)
  const best=bestLongShare(pair,rates), atBest=versusMarket(pair,1-best,rates,market)
  const presets:[string,number,number|null][]=[['Best Sharpe',best,1],['50 / 50',.5,1],['Market risk',best,atBest.sizeVol],['Market return',best,atBest.sizeReturn]]
  const long=data.companies[pair.long], short=data.companies[pair.short]
  const legs=[['Buy',pair.long,long.valuation,longAmount(position)],['Sell short',pair.short,short.valuation,shortAmount(position)]] as const
  const moves:[string,number,number][]=[['Both reach the retained value',pair.upsideLong,pair.upsideShort],['Long gets halfway',pair.upsideLong/2,pair.upsideShort],['Nothing moves',0,0],['Sector falls 20%',-.2,-.2],['Sector rises 20%',.2,.2],['Spread goes against you',-.15,.15]]
  const path=Array.from({length:13},(_,i)=>{const m=Math.round(months*i/12*10)/10, x=outlook(pair,{...position,months:m},rates);return {month:m,expected:Math.round(capital+x.gain),cash:Math.round(capital+x.cashGain),band:[Math.round(capital+x.gain-x.deviation),Math.round(capital+x.gain+x.deviation)]}})
  const call=marginCallRise(position,maintenance)
  const slider=(label:string,shown:string,value:number,min:number,max:number,step:number,set:(v:number)=>void)=><label className="val-slider"><span>{label}: <strong>{shown}</strong></span><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e=>set(Number(e.target.value))}/></label>
  return <>
    <Card title={`1. Your position · long ${BREWER_NAMES[pair.long]}, short ${BREWER_NAMES[pair.short]}`} note="Presets follow the four portfolios of the study. Size is the long plus the short, as a multiple of your capital. ">
      <div className="val-presets">{presets.map(([name,share,total])=>{const usable=total!==null&&total<=3, on=usable&&Math.abs(share-longShare)<.001&&Math.abs(total-size)<.001
        return <button key={name} disabled={!usable} className={on?'selected':''} aria-pressed={on} onClick={()=>{setLongShare(share);setSize(total!)}}>{name}</button>})}</div>
      <div className="val-inputs">
        <div><label className="val-amount"><span>Amount invested (EUR)</span><input type="number" inputMode="numeric" min={0} step={1000} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
          {slider('Holding period',`${months} months`,months,3,36,3,setMonths)}</div>
        <div>{slider('Long share',`${pct(longShare,0)} long / ${pct(1-longShare,0)} short`,longShare,.3,MAX_LONG_SHARE,.01,setLongShare)}
          {slider('Total size',`${num(size,2)}x`,Math.round(size*100)/100,.25,3,.01,setSize)}</div>
      </div>
      <Table head={['Order','Amount (EUR)','Price (EUR)','Whole shares']} rows={legs.map(([side,id,v,value])=>[`${side} ${BREWER_NAMES[id]}`,num(Math.round(value)),num(v.priceEur,2),num(Math.floor(value/v.priceEur))])}/>
    </Card>
    <Card title="2. What to expect" note="Model outputs, not a promise. The expected return holds only if prices close the gap to the retained values over three years. The band is one standard deviation each side: roughly one time in three the result falls outside it.">
      <div className="metrics-grid val-metrics">
        <Metric label="Expected gain" value={gainText(o.gain)} cls={tone(o.gain)} hint={`${pct(o.expectedReturn)} a year`}/>
        <Metric label="Likely range" value={`${gainText(o.gain-o.deviation)} to ${gainText(o.gain+o.deviation)}`} hint={`Volatility ${pct(o.volatility)} a year`}/>
        <Metric label="Chance of doing worse than cash" value={pct(o.probabilityBelowCash,0)} hint={`Cash would earn ${eur(o.cashGain)}`}/>
        <Metric label="Sharpe ratio" value={num(o.sharpe,2)} hint={`Market: ${num((market.ret-rates.cash)/market.vol,2)}`}/>
      </div>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={path} margin={{left:8,right:8}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="month" {...axis}/><YAxis {...axis} width={64} domain={['auto','auto']} tickFormatter={v=>num(v)}/>
        <Tooltip contentStyle={tooltipStyle} labelFormatter={m=>`Month ${m}`} formatter={v=>Array.isArray(v)?v.map(x=>num(Number(x))).join(' to '):num(Number(v))}/>
        <Area isAnimationActive={false} dataKey="band" name="Likely range (EUR)" stroke="none" fill="#dfa654" fillOpacity={.18}/><Line isAnimationActive={false} dataKey="expected" name="Expected (EUR)" stroke="#dfa654" strokeWidth={2} dot={false}/>
        <Line isAnimationActive={false} dataKey="cash" name="Cash (EUR)" stroke="var(--muted)" strokeDasharray="4 4" dot={false}/><ReferenceLine y={capital} stroke="var(--line)"/></ComposedChart></ResponsiveContainer></div>
    </Card>
    <Card title={`3. Test a price scenario · over ${months} months`} note={`Moves are total share returns, dividends included. ${call===null?'':`A broker margin call would be triggered if ${BREWER_NAMES[pair.short]} rose about ${pct(Math.max(0,call),0)} (maintenance margin ${pct(maintenance,0)}). `}A short position has no ceiling on losses.`}>
      <div className="val-presets">{moves.map(([name,l,s])=><button key={name} onClick={()=>{setMoveLong(Math.round(l*100)/100);setMoveShort(Math.round(s*100)/100)}}>{name}</button>)}</div>
      <div className="val-inputs"><div>{slider(`${BREWER_NAMES[pair.long]} (long) moves`,signed(moveLong,0),moveLong,-.6,.6,.01,setMoveLong)}</div><div>{slider(`${BREWER_NAMES[pair.short]} (short) moves`,signed(moveShort,0),moveShort,-.6,.6,.01,setMoveShort)}</div></div>
      <div className="val-result" aria-live="polite"><strong className={tone(result.total)}>{gainText(result.total)}</strong><span>{capital?`${signed(result.total/capital)} on your ${eur(capital)}`:''}</span></div>
      <Table head={['Part of the result','EUR']} rows={[['Long leg',result.longLeg],['Short leg',result.shortLeg],['Interest on cash',result.interest],['Borrow and financing costs',result.costs]].map(([k,v])=>[k,<span className={tone(v as number)}>{gainText(v as number)}</span>])}/>
    </Card>
  </>
}

export function ChoiceTest({data,rates,onSimulate}:{data:Valuation; rates:Rates; onSimulate:(v:{long:string; short:string})=>void}) {
  const get=(id:string)=>data.assumptions.find(a=>a.id===id)!.value
  const [weighting,setWeighting]=useState<Weighting>('families'), [scenario,setScenario]=useState<Scenario>('moderate')
  const companyList=(sc:Scenario)=>Object.values(data.companies).map(c=>({id:c.id,price:c.valuation.price,costOfEquity:c.valuation.costOfEquity,volatility:c.valuation.volatility,comparable:c.valuation.final.comparable,revenueEur:c.valuation.final.revenueEur,
    values:c.valuation.final.scenarioValues[sc],variantUpsides:c.valuation.final.variantUpsides[sc]}))
  const {ids,matrix}=data.statistics.correlation
  const rules={...rates,upsideCap:get('upsideCap'),years:get('convergenceYears'),minCorrelation:get('minCorrelation'),minVariants:get('minVariants'),maxRevenueRatio:3}
  const s=study(companyList(scenario),(a,b)=>matrix[ids.indexOf(a)][ids.indexOf(b)],weighting,rules)
  const top=s.admissible[0]
  const select=<T extends string>(label:string,value:T,items:Record<T,string>,set:(v:T)=>void)=><label className="map-select-label">{label}<select aria-label={label} value={value} onChange={e=>set(e.target.value as T)}>{(Object.keys(items) as T[]).map(k=><option key={k} value={k}>{items[k]}</option>)}</select></label>
  return <>
    <Card title="Change the assumptions, see if the choice holds" note="Pairs are rebuilt with the rules of the selection funnel. The retained setting is the one used everywhere else in the app.">
      <div className="val-picker">{select('Weight of the methods',weighting,WEIGHTINGS,setWeighting)}{select('Scenario for 2026 results',scenario,SCENARIOS,setScenario)}
        <button className="val-link" onClick={()=>{setWeighting('families');setScenario('moderate')}}>Back to the retained setting</button></div>
      {top?<div className="val-result" aria-live="polite"><strong>Long {BREWER_NAMES[top.long]}, short {BREWER_NAMES[top.short]}</strong><span>Sharpe {num(top.sharpe,2)} · return {pct(top.expectedReturn)} · volatility {pct(top.volatility)} · correlation {num(top.correlation,2)}</span><button className="val-link" onClick={()=>onSimulate({long:top.long,short:top.short})}>Simulate this pair</button></div>
        :<p>No pair passes the rules under these assumptions.</p>}
      {top&&!s.strictRule&&<p className="val-neg">No pair passes every test under these assumptions. This is the closest one: it fails only the correlation test.</p>}
    </Card>
    <Card title="Upside by company under these assumptions">
      <Table head={['Company','Price','Value','Upside']} rows={[...s.rows].sort((a,b)=>b.upside-a.upside).map(c=>[data.companies[c.id].name,`${num(c.price,2)} ${data.companies[c.id].valuation.valuationCurrency}`,num(c.value,2),<span className={tone(c.upside)}>{signed(c.upside)}</span>])}/></Card>
    <Card title="Does the choice hold? Every combination of weighting and scenario" note="Pair rebuilt live for each setting. 'Closest' means no pair passes every test and the pair shown fails only the correlation test.">
      <Table head={['Weighting','Scenario','Pair (long / short)','Sharpe','Correlation','Passes every test']} rows={(Object.keys(WEIGHTINGS) as Weighting[]).flatMap(w=>(Object.keys(SCENARIOS) as Scenario[]).map(sc=>{
        const r=study(companyList(sc),(a,b)=>matrix[ids.indexOf(a)][ids.indexOf(b)],w,rules), t=r.admissible[0]
        return [WEIGHTINGS[w],SCENARIOS[sc],t?`${BREWER_NAMES[t.long]} / ${BREWER_NAMES[t.short]}`:'none',t?num(t.sharpe,2):DASH,t?num(t.correlation,2):DASH,r.strictRule?'yes':'closest']}))}/></Card>
  </>
}
