import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { BREWER_NAMES } from './Library'
import { Card, Table, axis, num, pct, signed, tone, tooltipStyle, type Pair, type Valuation } from './valuationData'
import { pairStats, type Rates } from './valuationMath'
import { MAX_LONG_SHARE, bestLongShare } from './investMath'

const mark=(ok:boolean)=><span className={ok?'val-pos':'val-neg'}>{ok?'Pass':'Fail'}</span>

// Every pair against every selection rule, so one can see which rule keeps a pair out.
export function Candidates({data,pairs,rates,picked,onPick}:{data:Valuation; pairs:Pair[]; rates:Rates; picked:string; onPick:(p:Pair)=>void}) {
  const get=(id:string)=>data.assumptions.find(a=>a.id===id)!.value
  const minCorr=get('minCorrelation'), minVar=get('minVariants')
  const rows=[...pairs].filter(p=>p.underOver).sort((a,b)=>b.sharpe5050-a.sharpe5050)
  return <Card title="Candidates · pairs with an undervalued long and an overvalued short" note={`Sorted by Sharpe at 50/50. A pair is eligible only if every test passes. Several pairs have a good Sharpe but fail one test: the Sharpe alone is not the criterion. Ratio limit: long at most 3x the short.`}>
    <Table head={['Pair (long / short)','Sharpe','Return','Variants ≥ '+minVar+'/12',`Correlation ≥ ${minCorr}`,'Return above cash','Comparable','Eligible','Best long share']}
      rows={rows.map(p=>[<button className="val-link" onClick={()=>onPick(p)}>{p.label}</button>,<b>{num(p.sharpe5050,2)}</b>,pct(p.return5050),<>{mark(p.variantsAgreeing>=minVar)} {p.variantsAgreeing}</>,<>{mark(p.correlation>=minCorr)} {num(p.correlation,2)}</>,
        mark(p.return5050>rates.cash),mark(p.comparable),<b className={p.eligible?'val-pos':'val-neg'}>{p.eligible?'Yes':'No'}</b>,<span title={p.bestLongWeight>=MAX_LONG_SHARE?'Held back by the 3 to 1 limit':''}>{pct(Math.min(p.bestLongWeight,MAX_LONG_SHARE),0)}{p.bestLongWeight>=MAX_LONG_SHARE?' (limit)':''}</span>])}/>
    <p className="lib-note">Selected: {picked}. Click a pair to study it below.</p>
  </Card>
}

const monthly=(data:Valuation,pair:Pair)=>{
  const {months,returns}=data.statistics
  const a=returns[pair.long], b=returns[pair.short]
  const rows:{month:string; long:number; short:number}[]=[]
  months.forEach((m,i)=>{const x=a?.[i], y=b?.[i];if(x!=null&&y!=null)rows.push({month:m,long:x,short:y})})
  return rows
}
const sd=(v:number[])=>{const m=v.reduce((a,b)=>a+b,0)/v.length;return Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/(v.length-1))}
const corr=(x:number[],y:number[])=>{const mx=x.reduce((a,b)=>a+b,0)/x.length, my=y.reduce((a,b)=>a+b,0)/y.length
  return x.reduce((s,v,i)=>s+(v-mx)*(y[i]-my),0)/Math.sqrt(x.reduce((s,v)=>s+(v-mx)**2,0)*y.reduce((s,v)=>s+(v-my)**2,0))}

export function Depth({data,pair,rates,market}:{data:Valuation; pair:Pair; rates:Rates; market:{ret:number; vol:number}}) {
  const best=bestLongShare(pair,rates)
  const shares=Array.from({length:46},(_,i)=>.3+i/100)
  const sharpeCurve=shares.map(l=>({long:Math.round(l*100),sharpe:pairStats(pair,1-l,1,rates).sharpe,ret:pairStats(pair,1-l,1,rates).expectedReturn*100}))
  // Return and risk as the position is scaled up, for three constructions, against the market.
  const sizes=Array.from({length:13},(_,i)=>.25+i*.25)
  const frontier=[['50/50',.5],[`Best Sharpe (${pct(best,0)} long)`,best]] as [string,number][]
  const rows=monthly(data,pair)
  const L=rows.map(r=>r.long), S=rows.map(r=>r.short)
  const roll=rows.map((r,i)=>i<35?null:{month:r.month,correlation:corr(L.slice(i-35,i+1),S.slice(i-35,i+1)),
    pair:(()=>{let g=1;for(let k=i-11;k<=i;k++)g*=1+.5*L[k]-.5*S[k];return (g-1)*100})()}).filter(Boolean) as {month:string; correlation:number; pair:number}[]
  const pairMonth=rows.map((r,i)=>({month:r.month,value:.5*L[i]-.5*S[i]}))
  const worst=[...pairMonth].sort((a,b)=>a.value-b.value).slice(0,6)
  const lossMonths=pairMonth.filter(m=>m.value<0).length
  const realisedVol=sd(pairMonth.map(m=>m.value))*Math.sqrt(12)
  const minCorr=data.assumptions.find(a=>a.id==='minCorrelation')!.value
  const below=roll.filter(r=>r.correlation<minCorr).length
  return <>
    <Card title={`Where is the best ratio? · ${pair.label}`} note={`The Sharpe ratio peaks at ${pct(best,0)} long within the limit of 3 to 1 (75% long). Beyond that the short leg is too small to hedge the long. Dashed line: the limit.`}>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={sharpeCurve} margin={{left:-8,right:12}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="long" {...axis} tickFormatter={v=>`${v}%`}/><YAxis {...axis} domain={['auto','auto']}/>
        <Tooltip contentStyle={tooltipStyle} labelFormatter={v=>`${v}% long`} formatter={v=>Number(v).toFixed(2)}/><ReferenceLine x={Math.round(best*100)} stroke="var(--amber)"/><ReferenceLine x={75} stroke="var(--negative)" strokeDasharray="4 4"/>
        <Line dataKey="sharpe" name="Sharpe" stroke="#dfa654" dot={false} strokeWidth={2} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
    </Card>
    <Card title="Return against risk as the position grows" note="Each dot is a total size from 0.25x to 3x capital (long plus short). The market dot is the benchmark. A pair line above and to the left of the market is more efficient.">
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><ScatterChart margin={{left:-4,right:12}}><CartesianGrid stroke="var(--line)"/><XAxis type="number" dataKey="vol" name="Volatility" unit="%" {...axis} domain={['auto','auto']}/><YAxis type="number" dataKey="ret" name="Return" unit="%" {...axis} domain={['auto','auto']}/><ZAxis range={[50,50]}/>
        <Tooltip contentStyle={tooltipStyle} cursor={{strokeDasharray:'3 3'}} formatter={v=>Number(v).toFixed(1)}/>
        {frontier.map(([name,l],i)=><Scatter key={name} name={name} line data={sizes.map(z=>{const s=pairStats(pair,1-l,z,rates);return {vol:s.volatility*100,ret:s.expectedReturn*100}})} fill={['#8fa9c9','#dfa654'][i]} isAnimationActive={false}/>)}
        <Scatter name="STOXX Europe 600" data={[{vol:market.vol*100,ret:market.ret*100}]} fill="#c77f72" shape="diamond" isAnimationActive={false}/></ScatterChart></ResponsiveContainer></div>
      <p className="lib-note"><span style={{color:'#8fa9c9'}}>●</span> 50/50 · <span style={{color:'#dfa654'}}>●</span> best Sharpe · <span style={{color:'#c77f72'}}>◆</span> market. Above 1x, financing costs reduce the return.</p>
    </Card>
    <Card title="Does the hedge hold over time? Rolling 36-month correlation" note={`Below ${minCorr} the short leg no longer protects the long leg. This pair was below that line in ${below} of ${roll.length} rolling windows (${pct(roll.length?below/roll.length:0,0)}).`}>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={roll} margin={{left:-14}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="month" {...axis} minTickGap={40}/><YAxis {...axis} domain={[-.2,1]}/><Tooltip contentStyle={tooltipStyle} formatter={v=>Number(v).toFixed(2)}/><ReferenceLine y={minCorr} stroke="var(--negative)" strokeDasharray="4 4"/>
        <Line dataKey="correlation" name="Correlation" stroke="#73a88b" dot={false} strokeWidth={2} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
    </Card>
    <Card title="Past 12-month result of the 50/50 pair (%)" note={`Ten years of monthly returns in EUR, without cash interest or costs. Realised volatility ${pct(realisedVol)} a year against ${pct(pair.vol5050)} assumed. The pair lost money in ${lossMonths} of ${pairMonth.length} months.`}>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={roll} margin={{left:-14}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="month" {...axis} minTickGap={40}/><YAxis {...axis}/><Tooltip contentStyle={tooltipStyle} formatter={v=>`${Number(v).toFixed(1)}%`}/><ReferenceLine y={0} stroke="var(--muted)"/>
        <Line dataKey="pair" name="12-month result" stroke="#dfa654" dot={false} strokeWidth={2} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
    </Card>
    <Card title="Worst months in the past" note="What a bad month looks like for this pair, before cash interest.">
      <Table head={['Month','Pair result (50/50)','Long leg','Short leg']} rows={worst.map(w=>{const r=rows.find(x=>x.month===w.month)!;return [w.month,<span className={tone(w.value)}>{signed(w.value)}</span>,signed(r.long),signed(r.short)]})}/>
    </Card>
    <Card title="How the position would be run" note="Rules written before the trade, so they are not decided in a panic.">
      <dl className="lib-dl">{[
        ['Entry','Open both legs the same day at the chosen ratio. Long at most 3 times the short, because beyond that the short leg no longer offsets the market risk of the long.'],
        ['Rebalance','Every quarter, bring the ratio back to its target. A winning short grows and silently raises the risk.'],
        ['Update the values','When a company reports, re-run its methods. Close the pair if the long is no longer undervalued or the short no longer overvalued.'],
        ['Hedge check','Every quarter, check the rolling correlation. Under the minimum, cut the position by half.'],
        ['Exit','The gap to the retained value is expected to close over about three years. Take profit when most of it has closed, or when a stop on the spread is hit.'],
        ['Limits','Keep total size at or below 3x capital and watch the broker margin call level shown in the Invest tab.']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </Card>
    <p className="lib-note">{BREWER_NAMES[pair.long]} / {BREWER_NAMES[pair.short]}: {rows.length} months of common history.</p>
  </>
}
