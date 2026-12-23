import { useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BREWER_NAMES } from './Library'
import { Card, Table, axis, num, pct, signed, tone, tooltipStyle, type Model, type Pair } from './valuationData'
import { longAmount, outlook, scenarioPnl, shortAmount, type Position } from './investMath'

const eur=(v:number)=>`EUR ${num(Math.round(v))}`
const gainText=(v:number)=>`${v>0?'+':v<0?'−':''}EUR ${num(Math.abs(Math.round(v)))}`
const Metric=({label,value,cls,hint}:{label:string; value:string; cls?:string; hint?:string})=><div className="metric"><div className="metric-label">{label}</div><div className={`metric-value ${cls??''}`}>{value}</div>{hint&&<small className="val-hint">{hint}</small>}</div>

export function Simulator({data,pair}:{data:Model; pair:Pair}) {
  const rates=data.rates
  const [amount,setAmount]=useState('10000')
  const [longShare,setLongShare]=useState(.5), [months,setMonths]=useState(12)
  const [moveLong,setMoveLong]=useState(0), [moveShort,setMoveShort]=useState(0)
  const capital=Math.max(0,Number(amount)||0)
  const position:Position={capital,longShare,months}
  const o=outlook(pair,position,rates), result=scenarioPnl(position,moveLong,moveShort,rates)
  const presets:[string,number][]=[['50 / 50',.5],['Best Sharpe',1-pair.bestShort]]
  const long=data.companies[pair.long], short=data.companies[pair.short]
  const legs=[['Buy',pair.long,long,longAmount(position)],['Sell short',pair.short,short,shortAmount(position)]] as const
  const moves:[string,number,number][]=[['Both reach our value',pair.upsideLong,pair.upsideShort],['Both go halfway',pair.upsideLong/2,pair.upsideShort/2],['Nothing moves',0,0],['Sector falls 20%',-.2,-.2],['Sector rises 20%',.2,.2],['The gap goes against you',-.15,.15]]
  const path=Array.from({length:13},(_,i)=>{const m=Math.round(months*i/12*10)/10, x=outlook(pair,{...position,months:m},rates);return {month:m,expected:Math.round(capital+x.gain),cash:Math.round(capital+x.cashGain),band:[Math.round(capital+x.gain-x.deviation),Math.round(capital+x.gain+x.deviation)]}})
  const slider=(label:string,shown:string,value:number,min:number,max:number,step:number,set:(v:number)=>void)=><label className="val-slider"><span>{label}: <strong>{shown}</strong></span><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e=>set(Number(e.target.value))}/></label>
  return <>
    <Card title={`1. Your position · long ${BREWER_NAMES[pair.long]}, short ${BREWER_NAMES[pair.short]}`} note="No leverage: bought plus sold equals your capital.">
      <div className="val-presets">{presets.map(([name,share])=>{const on=Math.abs(share-longShare)<.001
        return <button key={name} className={on?'selected':''} aria-pressed={on} onClick={()=>setLongShare(share)}>{name}</button>})}</div>
      <div className="val-inputs">
        <div><label className="val-amount"><span>Amount invested (EUR)</span><input type="number" inputMode="numeric" min={0} step={1000} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
          {slider('Holding period',`${months} months`,months,3,36,3,setMonths)}</div>
        <div>{slider('Long share',`${pct(longShare,0)} long / ${pct(1-longShare,0)} short`,longShare,.2,1,.05,setLongShare)}</div>
      </div>
      <Table head={['Order','Amount (EUR)','Price (EUR)','Whole shares']} rows={legs.map(([side,id,v,value])=>[`${side} ${BREWER_NAMES[id]}`,num(Math.round(value)),num(v.priceEur,2),num(Math.floor(value/v.priceEur))])}/>
    </Card>
    <Card title="2. What to expect" note="Model outputs, not a promise. The expected return holds only if half of the gap to our value closes in 12 months. Longer periods use the same pace, which is optimistic. The band is one standard deviation each side: roughly one time in three the result falls outside it.">
      <div className="metrics-grid val-metrics">
        <Metric label="Expected gain" value={gainText(o.gain)} cls={tone(o.gain)} hint={`${pct(o.expectedReturn)} a year`}/>
        <Metric label="Likely range" value={`${gainText(o.gain-o.deviation)} to ${gainText(o.gain+o.deviation)}`} hint={`Volatility ${pct(o.volatility)} a year`}/>
        <Metric label="Chance of doing worse than cash" value={pct(o.probabilityBelowCash,0)} hint={`Cash would earn ${eur(o.cashGain)}`}/>
        <Metric label="Sharpe ratio" value={num(o.sharpe,2)} hint="Return above cash for each unit of risk"/>
      </div>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={path} margin={{left:8,right:8}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="month" {...axis}/><YAxis {...axis} width={64} domain={['auto','auto']} tickFormatter={v=>num(v)}/>
        <Tooltip contentStyle={tooltipStyle} labelFormatter={m=>`Month ${m}`} formatter={v=>Array.isArray(v)?v.map(x=>num(Number(x))).join(' to '):num(Number(v))}/>
        <Area isAnimationActive={false} dataKey="band" name="Likely range (EUR)" stroke="none" fill="#dfa654" fillOpacity={.18}/><Line isAnimationActive={false} dataKey="expected" name="Expected (EUR)" stroke="#dfa654" strokeWidth={2} dot={false}/>
        <Line isAnimationActive={false} dataKey="cash" name="Cash (EUR)" stroke="var(--muted)" strokeDasharray="4 4" dot={false}/><ReferenceLine y={capital} stroke="var(--line)"/></ComposedChart></ResponsiveContainer></div>
    </Card>
    <Card title={`3. Test a price scenario · over ${months} months`} note={`Moves are total share returns, dividends included. A short position has no ceiling on losses.`}>
      <div className="val-presets">{moves.map(([name,l,s])=><button key={name} onClick={()=>{setMoveLong(Math.round(l*100)/100);setMoveShort(Math.round(s*100)/100)}}>{name}</button>)}</div>
      <div className="val-inputs"><div>{slider(`${BREWER_NAMES[pair.long]} (long) moves`,signed(moveLong,0),moveLong,-.6,.6,.01,setMoveLong)}</div><div>{slider(`${BREWER_NAMES[pair.short]} (short) moves`,signed(moveShort,0),moveShort,-.6,.6,.01,setMoveShort)}</div></div>
      <div className="val-result" aria-live="polite"><strong className={tone(result.total)}>{gainText(result.total)}</strong><span>{capital?`${signed(result.total/capital)} on your ${eur(capital)}`:''}</span></div>
      <Table head={['Part of the result','EUR']} rows={[['Long leg',result.longLeg],['Short leg',result.shortLeg],['Interest on cash',result.interest],['Cost of borrowing the shares',result.costs]].map(([k,v])=>[k,<span className={tone(v as number)}>{gainText(v as number)}</span>])}/>
    </Card>
  </>
}
