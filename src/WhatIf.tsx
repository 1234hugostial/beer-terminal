import { useState } from 'react'
import { BREWER_NAMES } from './Library'
import { Card, Metrics, Tabs, num, pct, points, signed, tone, useWhatIf, type Model } from './valuationData'
import { keptUpside, legReturn, pairStats, readGrid } from './valuationMath'

type Lever='america'|'europe'|'other'|'price'|'margin'|'wacc'|'g'
const MARKET:[Lever,string,number,number,number][]=[
  ['america','Beer in North America (points a year)',-2,1,.1],['europe','Beer in Europe (points a year)',-2,1,.1],['other','Beer in the rest of the world (points a year)',-2,1,.1]]
const COMPANY:[Lever,string,number,number,number][]=[
  ['price','Prices and premium (points a year)',-1,1,.1],['margin','EBITDA margin (points)',-2,2,.1],['wacc','WACC (points)',-1,1,.1],['g','Growth after 2035, g (points)',-1,1,.1]]
type Settings=Record<string,number>
const PRESETS:[string,Settings][]=[
  ['Our base case',{}],['America falls 1 point faster',{'market.america':-1}],['America falls 1 point less',{'market.america':1}],['Europe falls 1 point faster',{'market.europe':-1}],
  ['Interest rates +1 point',{'long.wacc':1,'short.wacc':1}],['We are wrong on the buy only',{'long.wacc':.5,'long.margin':-1}]]

// Every assumption can move at the same time. The values come from grids calculated by the model, read between their points.
export function WhatIf({data}:{data:Model}) {
  const {data:grids,failed}=useWhatIf()
  const [settings,setSettings]=useState<Settings>({})
  const [target,setTarget]=useState<'Both companies'|'The buy'|'The sell'>('Both companies')
  if(!grids)return <p>{failed?'The what-if data could not load.':'Loading…'}</p>
  const {long,short}=data.chosen, names=[BREWER_NAMES[long],BREWER_NAMES[short]]
  const legs=target==='Both companies'?['long','short']:target==='The buy'?['long']:['short']
  const used=(k:Lever)=>[long,short].some(id=>grids[id].axes.some(a=>a[0]===k))
  const read=(id:string,leg:'long'|'short')=>readGrid(grids[id],Object.fromEntries(Object.entries(settings).filter(([k])=>k.startsWith('market.')||k.startsWith(leg)).map(([k,v])=>[k.split('.')[1],v])))
  const kept=(id:string,dcf:number)=>{const u=data.companies[id].upside;return 100*keptUpside(dcf/100,u.evEbitda,u.pe)}
  const dcf=[read(long,'long'),read(short,'short')], up=[kept(long,dcf[0]),kept(short,dcf[1])], base=[data.companies[long].upside.kept*100,data.companies[short].upside.kept*100]
  const gap=up[0]-up[1]
  const pair=data.pairs.find(p=>p.long===long&&p.short===short)!
  const ret=pairStats({...pair,returnLong:legReturn(up[0]/100,data.companies[long].dividendYield),returnShort:legReturn(up[1]/100,data.companies[short].dividendYield)},.5,data.rates).expectedReturn
  const slider=(keys:string[],[,label,min,max,step]:typeof MARKET[number])=>{const value=settings[keys[0]]??0
    return <label className="val-slider" key={label}><span>{label}: <strong>{points(value,1)}</strong></span><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e=>setSettings(s=>({...s,...Object.fromEntries(keys.map(k=>[k,Math.round(Number(e.target.value)*10)/10]))}))}/></label>}
  const at=(v:number)=>`${(Math.min(100,Math.max(-100,v))+100)/2}%`
  return <>
    <Card title="Move the assumptions, watch the gap" note={`Starts from the base market scenario. Changes to the market and prices apply from 2027 to 2035. Beer in a region only matters for a company that sells there: ${names[1]} has almost no sales in North America. The value is half our DCF, half multiples, and only the DCF moves here. Read from a grid of ${num(grids[long].grid.length+grids[short].grid.length)} DCF results, so figures between two points are approximate.`}>
      <div className="val-presets">{PRESETS.map(([name,s])=>{const on=JSON.stringify(s)===JSON.stringify(settings);return <button key={name} className={on?'selected':''} aria-pressed={on} onClick={()=>setSettings(s)}>{name}</button>})}</div>
      <div aria-live="polite"><Metrics items={[[`${names[0]} (buy): value against price`,`${points(up[0])}%`,tone(up[0])],[`${names[1]} (sell): value against price`,`${points(up[1])}%`,tone(up[1])],['Gap (points)',points(gap),tone(gap)],['Gap of our DCF alone (points)',points(dcf[0]-dcf[1]),tone(dcf[0]-dcf[1])],['Return at 50 / 50 if this is true',pct(ret),tone(ret)]]}/></div>
      <div className="val-field">{[long,short].map((id,i)=><div className="val-field-row" key={id}><span>{names[i]}</span>
        <div className="val-track">{[-50,50].map(t=><i key={t} className="val-grid" style={{left:at(t)}}/>)}<i className="val-zero" style={{left:at(0)}}/>
          <b className={`val-range ${up[i]<0?'neg':'pos'}`} style={{left:at(Math.min(0,up[i])),right:`calc(100% - ${at(Math.max(0,up[i]))})`}}/>
          <span className="val-dot" style={{left:at(base[i]),color:'var(--muted)'}} title="Our base case"/><span className={`val-dot ${tone(up[i])}`} style={{left:at(up[i])}}/></div>
        <small>base {signed(base[i]/100,0)}</small></div>)}
        <div className="val-field-row val-scale"><span/><div className="val-track">{[-100,-50,0,50,100].map(t=><em key={t} style={{left:at(t)}}>{t>0?'+':''}{t}%</em>)}</div><span/></div></div>
      <div className="val-inputs"><div><div className="card-label">The beer market</div>{MARKET.filter(m=>used(m[0])).map(m=>slider([`market.${m[0]}`],m))}</div>
        <div><div className="card-label">The companies</div><Tabs value={target} items={['Both companies','The buy','The sell'] as const} onChange={setTarget}/>{COMPANY.map(m=>slider(legs.map(l=>`${l}.${m[0]}`),m))}</div></div>
      <button className="val-link" onClick={()=>setSettings({})}>Reset</button></Card>
  </>
}
