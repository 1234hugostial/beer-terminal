// Pure calculations for the investment simulator and the choice test. No React, so tests can import this file.
import { pairStats, type PairInput, type Rates } from './valuationMath.ts'

export const WEIGHTINGS={dcf:'Average of market DCF and historical DCF (retained)',families:'Four families, equal weight (previous rule)',equal:'All 14 methods, equal weight',analysts50:'Analysts at 50%',analystsOnly:'Analysts only'} as const
export const SCENARIOS={moderate:'Moderate (retained)',none:'No scenario (before 2026 results)',severe:'Severe (China +2 pts, gap persists)'} as const
export type Weighting=keyof typeof WEIGHTINGS
export type Scenario=keyof typeof SCENARIOS

// Order of the 14 methods: 0-1 team DCF, 2-3 market DCF, 4-5 historical DCF (2 and 4 = retained, averaged), 6 consensus DCF, 7-11 peer multiples, 12 dividends, 13 analyst target. Before: 0-3 our DCFs, 4-5 historical DCF, 6 consensus DCF, 7-11 peer multiples, 12 dividends, 13 analyst target.
const ANALYSTS=[6,13]
const median=(v:number[])=>{const s=[...v].sort((a,b)=>a-b), m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2}
const average=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length

export function retainedValue(values:number[],weighting:Weighting) {
  const med=median(values)
  const capped=values.map(v=>Math.min(Math.max(v,.5*med),1.5*med))
  const of=(ix:number[])=>average(ix.map(i=>capped[i]))
  if(weighting==='dcf')return (values[2]+values[4])/2
  if(weighting==='equal')return average(capped)
  if(weighting==='analystsOnly')return of(ANALYSTS)
  if(weighting==='analysts50')return (of(ANALYSTS)+of([0,1,2,3,4,5,7,8,9,10,11,12]))/2
  return (of([0,1,2,3])+of([4,5,12])+of([7,8,9,10,11])+of(ANALYSTS))/4
}

export type StudyCompany={id:string; price:number; costOfEquity:number; volatility:number; comparable:boolean; revenueEur:number; values:number[]; variantUpsides:number[]}
export type StudyRules={cash:number; borrowFee:number; financingSpread:number; upsideCap:number; years:number; minVariants:number; maxRevenueRatio:number}
export type StudyPair=PairInput&{long:string; short:string; upsideLong:number; upsideShort:number; variantsAgreeing:number; comparable:boolean; underOver:boolean; revenueRatio:number; strict:boolean; sharpe:number; expectedReturn:number; volatility:number}

// Rebuilds every upside and pair for one weighting and one scenario, with the same rules as the workbook.
export function study(companies:StudyCompany[],correlation:(a:string,b:string)=>number,weighting:Weighting,rules:StudyRules) {
  const rows=companies.map(c=>{
    const value=retainedValue(c.values,weighting), upside=value/c.price-1
    const ret=(1+c.costOfEquity)*(1+Math.max(-rules.upsideCap,Math.min(rules.upsideCap,upside)))**(1/rules.years)-1
    return {...c,value,upside,ret}
  })
  const pairs:StudyPair[]=[]
  rows.forEach((a,i)=>rows.slice(i+1).forEach(b=>{
    const [long,short]=a.upside>=b.upside?[a,b]:[b,a]
    const input={returnLong:long.ret,returnShort:short.ret,volLong:long.volatility,volShort:short.volatility,correlation:correlation(long.id,short.id)}
    const s=pairStats(input,.5,1,rules)
    const agreeing=long.variantUpsides.filter((v,k)=>v>short.variantUpsides[k]).length
    const comparable=long.comparable&&short.comparable, underOver=long.upside>0&&short.upside<0
    const revenueRatio=Math.max(long.revenueEur,short.revenueEur)/Math.min(long.revenueEur,short.revenueEur)
    const basic=s.expectedReturn>rules.cash&&comparable&&revenueRatio<=rules.maxRevenueRatio
    pairs.push({...input,long:long.id,short:short.id,upsideLong:long.upside,upsideShort:short.upside,variantsAgreeing:agreeing,comparable,underOver,revenueRatio,
      strict:basic&&underOver&&agreeing>=rules.minVariants,sharpe:s.sharpe,expectedReturn:s.expectedReturn,volatility:s.volatility})
  }))
  const strict=pairs.filter(p=>p.strict)
  // Without a strict pair, the closest ones fail only the test on the number of agreeing variants: the best Sharpe comes first.
  const near=pairs.filter(p=>!p.strict&&p.underOver&&p.expectedReturn>rules.cash&&p.comparable&&p.revenueRatio<=rules.maxRevenueRatio).sort((a,b)=>b.sharpe-a.sharpe)
  const admissible=strict.length?strict.sort((a,b)=>b.sharpe-a.sharpe):near
  return {rows,pairs,admissible,strictRule:strict.length>0}
}

export type Position={capital:number; longShare:number; size:number; months:number}

export const longAmount=(p:Position)=>p.capital*p.size*p.longShare
export const shortAmount=(p:Position)=>p.capital*p.size*(1-p.longShare)

const normalCdf=(z:number)=>{
  const t=1/(1+.2316419*Math.abs(z))
  const tail=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))))
  return z>0?1-tail:tail
}

// Expected gain and one standard deviation in money, on the same basis as the stored spread path.
export function outlook(pair:PairInput,p:Position,r:Rates) {
  const s=pairStats(pair,1-p.longShare,p.size,r), t=p.months/12
  const gain=p.capital*s.expectedReturn*t, deviation=p.capital*s.volatility*Math.sqrt(t)
  return {...s,gain,deviation,cashGain:p.capital*r.cash*t,probabilityBelowCash:s.volatility?normalCdf(-(s.expectedReturn-r.cash)*Math.sqrt(t)/s.volatility):0}
}

// Gain or loss if the two shares move by the given total returns (dividends included) over the period.
export function scenarioPnl(p:Position,moveLong:number,moveShort:number,r:Rates) {
  const long=longAmount(p), short=shortAmount(p), t=p.months/12
  const longLeg=long*moveLong, shortLeg=-short*moveShort
  const interest=r.cash*t*(p.capital-long+short)
  const costs=-(r.borrowFee*short+r.financingSpread*Math.max(p.size-1,0)*p.capital)*t
  return {longLeg,shortLeg,interest,costs,total:longLeg+shortLeg+interest+costs}
}

export const marginCallRise=(p:Position,maintenance:number)=>p.longShare<1?(1-maintenance*p.size)/(p.size*(1-p.longShare)*(1+maintenance)):null

export const MAX_LONG_SHARE=.8

export function bestLongShare(pair:PairInput,r:Rates) {
  let best=.3
  for(let i=31;i<=MAX_LONG_SHARE*100;i++)if(pairStats(pair,1-i/100,1,r).sharpe>pairStats(pair,1-best,1,r).sharpe)best=i/100
  return best
}
