import { useEffect, useState, type ReactNode } from 'react'
import type { Grid, PairInput, Rates } from './valuationMath'

export type Year={year:number; type:'reported'|'projected'; revenue:number|null; ebitda:number|null; da:number|null; ebit:number|null; interest:number|null; tax:number|null; netIncome:number|null; capex:number|null; fcff:number|null; dividends:number|null; buybacks:number|null; netDebt:number|null; netDebtToEbitda:number|null}
export type Division={name:string; sales2026:number; share2025:number|null; share2030:number|null; share2035:number|null; market:number|null; shareGain:number|null; volumes:number|null; priceMix:number|null; sales:number|null}
export type Company={
  id:string; code:string; name:string; currency:string; unit:string; price:number; priceEur:number; value:number; verdict:string
  // Value against the price. value and upside.kept: half our DCF, a quarter EV/EBITDA, a quarter P/E. dcfValue: our DCF alone.
  dcfValue:number; upside:{kept:number; dcf:number; evEbitda:number; pe:number; dividends:number; analysts:number}
  scenarios:number[]; dcfScenarios:number[]; scenarioMean:number; evEbitda:number; pe:number; evEbitdaOurs:number; growth:number; growthInPrice:number; g:number; gInPrice:number; wacc:number; waccLong:number; valueSplit:number[]
  waccParts:{assetBeta:number; debtWeight:number; equityBeta:number; tax:number; leverage:number; creditSpread:number; later:number[]}
  steps:number[]; waccGrid:number[][]; shares:number; bridge:{label:string; value:number; perShare:number}[]
  dcfYears:{years:number[]; fcff:number[]; wacc:number[]; pv:number[]; cumulative:number[]}
  history:Year[]; divisions:Division[]; expectedReturn:number; dividendYield:number; volatility:number; beta:number; beerShare:number; salesEurBn:number
}
export type Pair=PairInput&{long:string; short:string; label:string; gap:number; upsideLong:number; upsideShort:number; correlation10:number; return5050:number; vol5050:number; sharpe5050:number
  bestShort:number; bestReturn:number; bestVol:number; bestSharpe:number; beerMin:number; common:number; sizeRatio:number; rules:boolean; logic:number; logicTests:boolean[]}
export type Zone={id:string; name:string; volumes:number[][]; salesLong:number; salesShort:number; effectLong:number; effectShort:number}
export type Model={
  meta:{version:string; priceDate:string; disclaimer:string}; rates:Rates
  stepLabels:string[]; scenarioNames:string[]; scenarioWeights:number[]; gridShifts:number[]; withoutDcf:string[]
  companies:Record<string,Company>; logicTests:string[]; pairs:Pair[]
  chosen:{long:string; short:string; story:string[]; weaknesses:string[]; risks:{test:string; gap:number; dcfGap:number; why:string; watch:string}[]
    scenarios:{name:string; weight:number; long:number; short:number; gap:number; ret:number}[]; cases:{name:string; gap:number; dcfGap:number; ret:number}[]; speed:{closed:number; ret:number}[]; breakEven:number}
  market:{years:number[]; zones:Zone[]}
  statistics:{months:string[]; returns:Record<string,number[]>; ids:string[]; correlation:number[][]
    risk:Record<string,{name:string; vol5:number; vol10:number; beta5:number; beta10:number; mean5:number; worstMonth5:number; maxDrawdown10:number}>}
}

export const BASE=import.meta.env.BASE_URL
// Loaded only when a screen that needs it is opened.
function loader<T>(file:string) {
  let cache:Promise<T>|null=null
  return ()=>{
    const [data,setData]=useState<T|null>(null)
    const [failed,setFailed]=useState(false)
    useEffect(()=>{
      cache??=fetch(`${BASE}data/${file}`).then(r=>{if(!r.ok)throw new Error(String(r.status));return r.json() as Promise<T>})
      cache.then(setData).catch(()=>{cache=null;setFailed(true)})
    },[])
    return {data,failed}
  }
}
export const useModel=loader<Model>('model.json')
export const useWhatIf=loader<Record<string,Grid>>('whatif.json')

export const longDate=(iso:string)=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
export const DASH='–'
export const num=(v:number|null|undefined,digits=0)=>v===null||v===undefined?DASH:v.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})
export const pct=(v:number|null|undefined,digits=1)=>v===null||v===undefined?DASH:`${(v*100).toFixed(digits).replace(/^-(0(\.0+)?)$/,'$1')}%`
// A figure that rounds to zero is shown without a sign.
const plus=(v:number,digits:number)=>{const s=v.toFixed(digits);return Number(s)===0?s.replace('-',''):`${v>0?'+':''}${s}`}
export const signed=(v:number|null|undefined,digits=1)=>v===null||v===undefined?DASH:`${plus(v*100,digits)}%`
export const points=(v:number,digits=0)=>plus(v,digits)
export const tone=(v:number|null|undefined)=>v===null||v===undefined||Math.abs(v)<5e-5?'':v>0?'val-pos':'val-neg'

export function Card({title,children,note}:{title:string; children:ReactNode; note?:ReactNode}) {
  return <section className="content-card lib-block"><div className="card-label">{title}</div>{children}{note&&<p className="lib-note">{note}</p>}</section>
}

export function Table({head,rows,wrap}:{head:ReactNode[]; rows:ReactNode[][]; wrap?:boolean}) {
  return <div className="lib-scroll"><table className={`lib-table val-table${wrap?' val-wrap':''}`}><thead><tr>{head.map((h,i)=><th key={i}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} className={j?'num':''}>{c}</td>)}</tr>)}</tbody></table></div>
}

export function Tabs<T extends string>({value,items,onChange}:{value:T; items:readonly T[]; onChange:(v:T)=>void}) {
  return <div className="segmented-control val-tabs" role="tablist">{items.map(i=><button key={i} role="tab" aria-selected={i===value} className={i===value?'selected':''} onClick={()=>onChange(i)}>{i}</button>)}</div>
}

export function Header({data,eyebrow,title,children}:{data:Model; eyebrow:string; title:string; children?:ReactNode}) {
  return <section className="report-header val-header"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>
    <p>Share prices of {longDate(data.meta.priceDate)}. {data.meta.disclaimer} Static data, no live prices.</p></div>{children}</section>
}

export const axis={stroke:'var(--muted)',tickLine:false,fontSize:11}
export const tooltipStyle={background:'var(--panel)',border:'1px solid var(--border)',borderRadius:8,fontSize:12}

export function Metrics({items}:{items:[string,string,string?][]}) {
  return <div className="metrics-grid val-metrics">{items.map(([label,value,cls])=><div className="metric" key={label}><div className="metric-label">{label}</div><div className={`metric-value ${cls??''}`}>{value}</div></div>)}</div>
}
