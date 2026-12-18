import { useEffect, useState, type ReactNode } from 'react'
import type { Dcf, PairInput } from './valuationMath'

export type Status='F'|'E'|'O'
export type RiskStats = { name:string; meanAnnualReturn:number; compoundAnnualReturn:number; volatility:number; maxDrawdown:number; returnOverDrawdown:number; returnOverVolatility:number; betaVsMarket:number }
export type Final = { value:number; upside:number; verdict:string; comparable:boolean; revenueEur:number; families:Record<'dcf'|'history'|'multiples'|'analysts',number>
  methods:{label:string; family:string; value:number; capped:boolean}[]; scenarioValues:Record<'moderate'|'none'|'severe',number[]>; variantUpsides:Record<'moderate'|'none'|'severe',number[]>; dcfCompare:{team:number; upsideTeam:number; analystTarget:number; upsideTarget:number; consensus:number; upsideConsensus:number; price:number; market:number; historical:number; average:number; upsideMarket:number; upsideHistorical:number; upsideAverage:number} }
export type Company = {
  id:string; code:string; name:string
  valuation:{ valuationCurrency:string; price:number; value:number; upsideBase:number; upsideMedian:number; upsideMin:number; upsideMax:number
    variantsUndervalued:number; variantsTotal:number; verdict:string; variants:{label:string; upside:number}[]
    scenarios:{name:string; weight:number; valuePerShare:number; upside:number}[]
    multiples:{evEbitdaDcf:number; evEbitdaMarket:number; terminalValueShare:number}; wacc:number; terminalGrowth:number
    priceEur:number; costOfEquity:number; volatility:number; final:Final }
  history:{year:number; type:'reported'|'projected'; revenue:number|null; revenueGrowth:number|null; ebitda:number|null; ebitdaMargin:number|null; fcff:number|null; fcffToEbitda:number|null; capexPctRevenue:number|null; netDebt:number|null; netDebtToEbitda:number|null}[]
  segments:{name:string; beerShare:number|null; marketShare2025:number|null; revenueAlcoholicBeer:number[]; revenueAlcoholFree:number[]; years:number[]}[]
  dcf:Dcf
}
export type Pair = PairInput & { long:string; short:string; label:string; underOver:boolean; eligible:boolean; upsideLong:number; upsideShort:number; variantsAgreeing:number
  return5050:number; vol5050:number; sharpe5050:number; bestLongWeight:number; pastAnnualReturn:number; netBeta5050:number; betaNeutralLongWeight:number; probabilityBeatCash:number; comparable:boolean; revenueRatio:number; nearMiss?:boolean }
type Leveraged = {scenario:string; size:number|null; long:number|null; short:number|null; expectedReturn:number|null; volatility:number|null; marketReturn:number; marketVolatility:number}
export type Valuation = {
  meta:{dataAsOf:string; priceDate:string; dcfBalanceSheetDate:string; dcfValuationDate:string; statusCodes:Record<Status,string>; disclaimer:string}
  assumptions:{id:string; label:string; value:number; status:Status; note:string}[]
  companies:Record<string,Company>
  families:{id:string; label:string; methods:number[]}[]
  valueRule:string
  sensitivity:{ base:{up:Record<string,number>; pair:[string,string,number][]}; tornado:{label:string; up:Record<string,number>; pair:[string,string,number][]}[]; favorable:{label:string; up:Record<string,number>}; unfavorable:{label:string; up:Record<string,number>}; reverse:Record<string,{base:number; dm:number|null; dp:number|null; bu:number|null}>; bu0:number }
  teamDcf:{variantLabels:string[]; companies:Record<string,{inflation:number; volumeTrend:number; terminalGrowth:number; waccBefore:number; riskSupplement:number; ebitda2025Model:number; ebitda2025Yahoo:number; ebitdaFactor:number; gordonPerShare:number; exitPerShare:number; scenarioFactor:number; scenarioNetDebtPerShare:number; gordonAfterScenario:number; exitAfterScenario:number; variantsPerShare:number[]; evOverEquity:number}>}
  marketSensitivity:{scenarios:{name:string; upside:Record<string,number>}[]}
  zoneShares:Record<string,{shares:Record<string,number>; unplaced:number; estimated:number}>
  withoutDcf:string[]
  market:{
    drivers:{region:string; populationGrowth:number; alcoholFreeShare2025:number; alcoholFreeGrowthTo2030:number; alcoholFreeGrowthAfter2030:number; perCapitaDrift:Record<string,number>}[]
    volumesMhlBase:{region:string; total:number[]; alcoholic:number[]; alcoholFree:number[]; years:number[]}[]
    scenarios:{name:string; weight:number}[]
    volumes2030ByScenario:{region:string; volume2025:number; volume2030:Record<string,number>}[]
    subMarketIndex:{name:string; '2025':number; '2030':number; '2035':number; cagr:number}[]
  }
  statistics:{months:string[]; returns:Record<string,(number|null)[]>; correlation:{ids:string[]; matrix:number[][]}; summary:Record<string,RiskStats>}
  longShort:{
    pairs:Pair[]; funnel:{step:string; pairs:number}[]; theory:{title:string; text:string}[]
    chosen:{ long:string; short:string; longWeight:number; shortWeight:number; thesis:string[]; weaknesses:string[]
      risks:{risk:string; warning:string; response:string}[]
      ratios:{name:string; long:number; short:number; netExposure:number; netBeta:number; expectedReturn:number; volatility:number; sharpe:number; pastWorstFall:number}[]
      returnDecomposition:Record<string,number>
      leverage:{size:number; grossExposure:number; expectedReturn:number; volatility:number; sharpe:number; pastWorstFall:number; lossIfSpreadMoves10:number; shortRiseForMarginCall:number}[]
      positions:{leg:string; shares:number; priceEur:number; valueEur:number}[]
      payoffMatrixEur:{moves:number[]; values:number[][]}
      spreadPath:{months:number; expectedGainAboveCash:number; minusOneSigma:number; plusOneSigma:number; probabilityBelowCash:number}[]
      backtest:{months:string[]; series:Record<string,number[]>}
      marketComparison:{leveraged:Leveraged[]}
      portfolios:{name:string; longShare:number; size:number; expectedReturn:number; volatility:number; sharpe:number}[] }
  }
  sources:{topic:string; source:string; limit:string}[]
}

export const BASE=import.meta.env.BASE_URL
let cache:Promise<Valuation>|null=null
// Loaded only when a screen that needs it is opened.
export function useValuation() {
  const [data,setData]=useState<Valuation|null>(null)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    cache??=fetch(`${BASE}data/valuation.json`).then(r=>{if(!r.ok)throw new Error(String(r.status));return r.json() as Promise<Valuation>})
    cache.then(setData).catch(()=>{cache=null;setFailed(true)})
  },[])
  return {data,failed}
}

export const DASH='–'
export const num=(v:number|null|undefined,digits=0)=>v===null||v===undefined?DASH:v.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})
export const pct=(v:number|null|undefined,digits=1)=>v===null||v===undefined?DASH:`${(v*100).toFixed(digits)}%`
export const signed=(v:number|null|undefined,digits=1)=>v===null||v===undefined?DASH:`${v>0?'+':''}${(v*100).toFixed(digits)}%`
export const tone=(v:number|null|undefined)=>v===null||v===undefined?'':v>0?'val-pos':v<0?'val-neg':''

export function Badge({status}:{status:string|null}) {
  const label={F:'Fact or reported figure',E:'Estimate or model output',O:'Judgement or assumption'} as Record<string,string>
  return status?<span className={`val-badge val-badge-${status[0]}`} title={label[status]??status}>{status}</span>:<span>{DASH}</span>
}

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

export function Header({data,eyebrow,title,children}:{data:Valuation; eyebrow:string; title:string; children?:ReactNode}) {
  return <section className="report-header val-header"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>
    <p>Data as of {data.meta.dataAsOf}. Student case study. Not investment advice. Static data, no live prices.</p></div>{children}</section>
}

export const axis={stroke:'var(--muted)',tickLine:false,fontSize:11}
export const tooltipStyle={background:'var(--panel)',border:'1px solid var(--border)',borderRadius:8,fontSize:12}
