// Pure calculations for the valuation and long/short tabs. No React, so tests can import this file.
export type Unit = {
  name:string; years:number[]; revenue:number[]; ebitda:number[]; da:number[]; tax:number[]; fcff:number[]; wacc:number[]; discountFactor:number[]; pv:number[]
  capex?:number[]; leases?:number[]; workingCapital?:number[]; capexLeasesWc?:number[]
  terminalFcff:number; terminalWacc:number; terminalValue:number; pvTerminal:number
}
export type HeadOffice = { fcff:number[]; wacc:number[]; discountFactor:number[]; pv:number[]; terminalWacc:number; terminalValue:number; pvTerminal:number }
export type Dcf = {
  unit:string; balanceSheetDate:string; valuationDate:string; timeStepYears:number[]; cashFlowWeight:number[]; terminalGrowth:number; terminalValueShare:number
  units:Unit[]; headOffice:HeadOffice; bridge:{label:string; value:number}[]; rollForwardFactor:number; dividendsSinceBalanceDate:number; sharesMillion:number; fxPerValueUnit:number
  enterpriseValueModel:number; sensitivity:{waccShift:number[]; terminalGrowth:number[]; valuePerShare:number[][]}
  inputs:{label:string; status:string|null; value:number|string|null; note:string|null}[]
}

const discountFactors=(wacc:number[],steps:number[],shift:number)=>{
  let factor=1
  return wacc.map((w,k)=>factor*=(1+w+shift)**-steps[k])
}

// Enterprise value with every WACC moved by dW and terminal growth g; the terminal cash flow is held fixed.
export function enterpriseValue(dcf:Dcf,dW=0,g=dcf.terminalGrowth) {
  const one=(fcff:number[],wacc:number[],terminalFcff:number,terminalWacc:number)=>{
    const df=discountFactors(wacc,dcf.timeStepYears,dW)
    const explicit=fcff.reduce((sum,f,y)=>sum+f*dcf.cashFlowWeight[y]*df[y],0)
    return explicit+terminalFcff*(1+g)/(terminalWacc+dW-g)*df[df.length-1]
  }
  const head=dcf.headOffice
  return dcf.units.reduce((sum,u)=>sum+one(u.fcff,u.wacc,u.terminalFcff,u.terminalWacc),0)
    +one(head.fcff,head.wacc,head.fcff[head.fcff.length-1],head.terminalWacc)
}

export function whatIfValue(dcf:Dcf,baseValue:number,dW:number,g:number) {
  return baseValue+(enterpriseValue(dcf,dW,g)-enterpriseValue(dcf))*dcf.rollForwardFactor/dcf.sharesMillion/dcf.fxPerValueUnit
}

export const lowestTerminalWacc=(dcf:Dcf)=>Math.min(...dcf.units.map(u=>u.terminalWacc),dcf.headOffice.terminalWacc)

export type PairInput = { returnLong:number; returnShort:number; volLong:number; volShort:number; correlation:number }
export type Rates = { cash:number; borrowFee:number; financingSpread:number }

export function pairStats(p:PairInput,shortShare:number,leverage:number,r:Rates) {
  const wS=shortShare, wL=1-wS
  const base=r.cash+wL*(p.returnLong-r.cash)-wS*(p.returnShort-r.cash)-r.borrowFee*wS
  const vol=Math.sqrt(Math.max(0,(wL*p.volLong)**2+(wS*p.volShort)**2-2*wL*wS*p.correlation*p.volLong*p.volShort))
  const expectedReturn=r.cash+leverage*(base-r.cash)-r.financingSpread*Math.max(leverage-1,0)
  const volatility=leverage*vol
  return {expectedReturn, volatility, sharpe:volatility?(expectedReturn-r.cash)/volatility:0}
}

// Size needed to match the market's risk, or its expected return.
export function versusMarket(p:PairInput,shortShare:number,r:Rates,market:{ret:number; vol:number}) {
  const one=pairStats(p,shortShare,1,r)
  const sizeVol=market.vol/one.volatility
  const target=market.ret-r.cash, excess=one.expectedReturn-r.cash
  let sizeReturn:number|null=null
  if(excess>0&&target<=excess)sizeReturn=target/excess
  else if(excess>r.financingSpread)sizeReturn=(target-r.financingSpread)/(excess-r.financingSpread)
  return {sizeVol, returnAtMarketVol:pairStats(p,shortShare,sizeVol,r).expectedReturn, sizeReturn, volAtMarketReturn:sizeReturn===null?null:sizeReturn*one.volatility}
}
