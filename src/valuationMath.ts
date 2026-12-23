// Pure calculations for the valuation and long/short tabs. No React, so tests can import this file.
export type PairInput = { returnLong:number; returnShort:number; volLong:number; volShort:number; correlation:number }
export type Rates = { cash:number; borrowFee:number }

// Long plus short always equals 100% of the capital: no leverage. The rest of the money earns the cash rate.
export function pairStats(p:PairInput,shortShare:number,r:Rates) {
  const wS=shortShare, wL=1-wS
  const expectedReturn=r.cash+wL*(p.returnLong-r.cash)-wS*(p.returnShort-r.cash)-r.borrowFee*wS
  const volatility=Math.sqrt(Math.max(0,(wL*p.volLong)**2+(wS*p.volShort)**2-2*wL*wS*p.correlation*p.volLong*p.volShort))
  return {expectedReturn, volatility, sharpe:volatility?(expectedReturn-r.cash)/volatility:0}
}

// Expected return of one share over 12 months: part of the gap to the value closes, plus the dividend.
export const legReturn=(upside:number,dividendYield:number,closed=.5)=>closed*upside+dividendYield

// Value we keep against the price: half our DCF, a quarter for each multiple. The multiples do not move with our assumptions.
export const keptUpside=(dcf:number,evEbitda:number,pe:number)=>dcf/2+(evEbitda+pe)/4

// Grids calculated by the valuation model: value against the price (%) for every combination of the axes, last axis first to move.
export type Grid = { axes:[string,number[]][]; grid:number[] }

// Linear reading between the points of the grid. Settings outside an axis stop at its end.
export function readGrid(g:Grid,settings:Record<string,number>) {
  let corners:[number,number][]=[[0,1]]
  for(const [name,points] of g.axes){
    const x=Math.min(points[points.length-1],Math.max(points[0],settings[name]??0))
    let i=points.findIndex((p,k)=>k<points.length-1&&x>=p&&x<=points[k+1])
    if(i<0)i=0
    const share=(x-points[i])/(points[i+1]-points[i])
    corners=corners.flatMap(([at,weight])=>([[at*points.length+i,weight*(1-share)],[at*points.length+i+1,weight*share]] as [number,number][]).filter(c=>c[1]>0))
  }
  return corners.reduce((sum,[at,weight])=>sum+weight*g.grid[at],0)
}

// Value per share if every future cash flow changes by `change` and every WACC by `dW`.
export type NewsInput = { price:number; value:number; enterprisePerShare:number; minorityPerShare:number; shifts:number[]; upsideByWacc:number[] }
export function newsValue(c:NewsInput,change:number,dW:number) {
  const own=c.value/(c.value-c.minorityPerShare) // part of the equity that belongs to the shareholders
  const atWacc=c.price*(1+readGrid({axes:[['wacc',c.shifts]],grid:c.upsideByWacc},{wacc:dW}))
  const enterprise=c.enterprisePerShare+(atWacc-c.value)/own
  return atWacc+enterprise*change*own
}
