// Timing indicators computed from the ten years of monthly total returns in the valuation file.
// Monthly data only: no daily prices, no volumes, no balance sheets.
export const index=(r:number[])=>r.reduce<number[]>((a,x)=>(a.push((a.length?a[a.length-1]:100)*(1+x)),a),[])
const mean=(x:number[])=>x.reduce((a,b)=>a+b,0)/x.length
const sd=(x:number[])=>{const m=mean(x);return Math.sqrt(x.reduce((a,b)=>a+(b-m)**2,0)/(x.length-1))}

export function ratioZ(a:number[],b:number[],window=36) {
  const ratio=a.map((x,i)=>x/b[i]), last=ratio[ratio.length-1], hist=ratio.slice(-window)
  const full=(last-mean(ratio))/sd(ratio), recent=(last-mean(hist))/sd(hist)
  return {ratio,full,recent}
}
export function correlation(a:number[],b:number[]) {
  const ma=mean(a),mb=mean(b);let n=0,da=0,db=0
  a.forEach((x,i)=>{n+=(x-ma)*(b[i]-mb);da+=(x-ma)**2;db+=(b[i]-mb)**2});return n/Math.sqrt(da*db)
}
export const rollingCorrelation=(a:number[],b:number[],w=36)=>a.map((_,i)=>i+1<w?null:correlation(a.slice(i+1-w,i+1),b.slice(i+1-w,i+1)))

// Engle-Granger: regress log A on log B, then a Dickey-Fuller test on the residual (no lags).
// 5% critical value about -3.4 for two series and about 120 points. A rough check, not a proof.
export function cointegration(a:number[],b:number[]) {
  const x=b.map(Math.log), y=a.map(Math.log), mx=mean(x), my=mean(y)
  const beta=x.reduce((s,v,i)=>s+(v-mx)*(y[i]-my),0)/x.reduce((s,v)=>s+(v-mx)**2,0), alpha=my-beta*mx
  const e=y.map((v,i)=>v-alpha-beta*x[i]), de=e.slice(1).map((v,i)=>v-e[i]), lag=e.slice(0,-1)
  const g=lag.reduce((s,v,i)=>s+v*de[i],0)/lag.reduce((s,v)=>s+v*v,0)
  const res=de.map((v,i)=>v-g*lag[i]), se=Math.sqrt(res.reduce((s,v)=>s+v*v,0)/(res.length-1)/lag.reduce((s,v)=>s+v*v,0))
  return {beta,t:g/se,cointegrated:g/se<-3.4}
}
export const growth=(i:number[],m:number)=>i[i.length-1]/i[i.length-1-m]-1
export const sma=(i:number[],n:number)=>mean(i.slice(-n))
export function rsi(r:number[],n=14) {
  const w=r.slice(-n),up=mean(w.map(x=>Math.max(x,0))),dn=mean(w.map(x=>Math.max(-x,0)));return dn===0?100:100-100/(1+up/dn)
}
