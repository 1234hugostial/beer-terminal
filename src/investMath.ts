// Pure calculations for the investment simulator. No React, so tests can import this file.
import { pairStats, type PairInput, type Rates } from './valuationMath.ts'

export type Position={capital:number; longShare:number; months:number}

export const longAmount=(p:Position)=>p.capital*p.longShare
export const shortAmount=(p:Position)=>p.capital*(1-p.longShare)

const normalCdf=(z:number)=>{
  const t=1/(1+.2316419*Math.abs(z))
  const tail=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))))
  return z>0?1-tail:tail
}

// Expected gain and one standard deviation in money.
export function outlook(pair:PairInput,p:Position,r:Rates) {
  const s=pairStats(pair,1-p.longShare,r), t=p.months/12
  const gain=p.capital*s.expectedReturn*t, deviation=p.capital*s.volatility*Math.sqrt(t)
  return {...s,gain,deviation,cashGain:p.capital*r.cash*t,probabilityBelowCash:s.volatility?normalCdf(-(s.expectedReturn-r.cash)*Math.sqrt(t)/s.volatility):0}
}

// Gain or loss if the two shares move by the given total returns (dividends included) over the period.
export function scenarioPnl(p:Position,moveLong:number,moveShort:number,r:Rates) {
  const long=longAmount(p), short=shortAmount(p), t=p.months/12
  const longLeg=long*moveLong, shortLeg=-short*moveShort
  const interest=r.cash*t*(p.capital-long+short)
  const costs=-r.borrowFee*short*t
  return {longLeg,shortLeg,interest,costs,total:longLeg+shortLeg+interest+costs}
}
