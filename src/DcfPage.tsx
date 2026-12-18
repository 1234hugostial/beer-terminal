import { useState } from 'react'
import { BREWER_NAMES } from './Library'
import { OurDcf } from './Valuation'
import { Badge, Card, Header, Table, Tabs, num, pct, signed, tone, useValuation, type Company, type Valuation } from './valuationData'
import { enterpriseValue } from './valuationMath'

const TABS=['Summary','Formulas','Assumptions','Worked example'] as const
const ORDER=['abi','heineken','carlsberg','asahi','kirin','constellation','molson_coors','royal_unibrew','cr_beer']

export default function DcfPage({onOpen}:{onOpen:(id:string|null)=>void}) {
  const {data,failed}=useValuation()
  const [tab,setTab]=useState<typeof TABS[number]>('Summary')
  if(!data)return <main className="report"><p>{failed?'The valuation data could not load.':'Loading DCF…'}</p></main>
  return <main className="report">
    <Header data={data} eyebrow="Discounted cash flow · nine brewers" title="Our DCF"/>
    <Tabs value={tab} items={TABS} onChange={setTab}/>
    {tab==='Summary'&&<OurDcf data={data} onOpen={onOpen}/>}
    {tab==='Formulas'&&<div className="dcf-text"><Formulas data={data}/></div>}
    {tab==='Assumptions'&&<div className="dcf-text"><Assumptions data={data}/></div>}
    {tab==='Worked example'&&<div className="dcf-text"><Example data={data} onOpen={onOpen}/></div>}
  </main>
}

const F=({children}:{children:string})=><code className="dcf-formula">{children}</code>
const days=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/864e5)

function Formulas({data}:{data:Valuation}) {
  const h=data.companies.heineken.dcf
  const rows:[string,string,string][]=[
    ['1. Free cash flow of a region or segment','FCFF = EBITDA − tax on EBIT − capex − new leases − working capital and other cash items','EBIT = EBITDA − D&A. Tax is charged on EBIT at the tax rate of the region. Leases are treated as a cash cost, so net debt includes lease debt.'],
    ['2. Discount factor','DF(t) = DF(t−1) × (1 + WACC(t)) ^ −step(t)',`The steps are ${h.timeStepYears.slice(0,3).join(', ')}, then 1 year. Each region or segment has its own WACC path, so each has its own discount factors.`],
    ['3. Present value of the explicit flows','PV = Σ FCFF(t) × weight(t) × DF(t)',`The weight is ${h.cashFlowWeight[0]} for 2026 (only the part of the year after the ${h.balanceSheetDate} balance sheet) and 1 afterwards. The forecast runs to 2035.`],
    ['4. Terminal value, perpetual growth','TV = FCFF(2035) × (1 + g) / (WACC terminal − g)','g = long-term growth of the currency of the flows (inflation of the currency, normalised with the volume trend). WACC terminal is the weighted one of the group. The value is discounted with the 2035 factor.'],
    ['5. Terminal value, exit multiple (retained)','TV = EBITDA(2035) × exit EV/EBITDA multiple','The multiple is an input of each model (see the Assumptions tab). The retained value uses this terminal value; the perpetual-growth value is shown next to it as the optimistic reading.'],
    ['6. Enterprise value','EV = Σ regions or segments (PV explicit + PV terminal) + head office','Head office and unallocated costs are discounted the same way and are negative.'],
    ['7. From enterprise value to equity','Equity = EV − net debt incl. leases − pensions after tax − minorities + associates, JVs and other','Balance sheet at 30 June 2026.'],
    ['8. Roll-forward to the valuation date','Equity(valuation date) = Equity(balance sheet) × roll-forward factor − dividends paid since',`Factor = (1 + cost of equity) ^ (days / 365). From ${h.balanceSheetDate} to ${h.valuationDate} there are ${days(h.balanceSheetDate,h.valuationDate)} days.`],
    ['9. Value per share','Value per share = Equity(valuation date) / number of shares / currency unit','Shares in millions, in the listing currency of each share.'],
    ['10. Cost of capital','WACC = E/(D+E) × cost of equity + D/(D+E) × cost of debt × (1 − tax)','Cost of equity = risk-free rate + beta × equity premium (+ country risk by region). Beta = team unlevered beta re-levered with each group\'s debt. The file stores the resulting rates, not each ingredient; the textbook form is shown here.'],
    ['11. December normalisation (EBITDA factor)','Factor = 1 − w + w × EBITDA 2025 (Yahoo) / EBITDA 2025 (model), with w = 0.5','Applied to the value from the exit multiple so that the 2025 EBITDA of the model matches market data.'],
    ['12. Moderate scenario','Value after scenario = value × scenario factor','Where 2026 results are weaker than the projection, revenue and margin are lowered (full effect to 2028, none from 2030). The factor applies to enterprise value; net debt does not move.'],
    ['13. Verdict','Upside = retained value per share / share price − 1','Price of 16 December 2026. Above zero: undervalued. Below: overvalued.'],
    ['14. Twelve variants','Discount rate −0.5 / 0 / +0.5 point × g −0.25 / +0.25 point × two terminal values','The team keeps a pair only if at least 10 of the 12 variants agree on the sign of the spread.']]
  return <>
    <Card title="The formulas of our DCF" note="Step by step, from the cash flow of a region to the value of a share. The Worked example tab applies them to a company with the figures of the file.">
      <Table head={['Step','Formula','What it means']} wrap rows={rows.map(([a,f,t])=>[a,<F>{f}</F>,t])}/></Card>
    <Card title="Two terminal values" note="They use the same cash flows and the same discount rate. They differ only by the way the end of 2035 is valued.">
      <Table head={['','Perpetual growth','Exit multiple']} wrap rows={[
        ['Idea','The cash flow of 2035 grows at g for ever','The business is sold in 2035 at a multiple of its EBITDA'],
        ['Depends on','g and the terminal WACC (the gap between them)','The multiple and the 2035 EBITDA'],
        ['Weakness','Very sensitive when WACC − g is small','The multiple is a market view, not a result of the model'],
        ['Role','Reference (optimistic for most groups)','Retained']]}/></Card>
  </>
}

const ASSUMPTION_IDS=['bund10y','equityRiskPremium','marketExpectedReturn','convergenceYears','upsideCap','minVariants']

function Assumptions({data}:{data:Valuation}) {
  const list=ORDER.map(id=>data.companies[id]).filter(Boolean)
  const labels:string[]=[]
  for(const c of list)for(const i of c.dcf.inputs)if(!labels.includes(i.label))labels.push(i.label)
  const fmt=(label:string,v:number|string|null)=>v===null||v===undefined?'–':typeof v==='number'?/year/i.test(label)&&Number.isInteger(v)?String(v):(/%|rate|growth|margin|WACC|cost of|tax|share|beta/i.test(label)&&Math.abs(v)<1.5?pct(v,2):num(v,Math.abs(v)<100?2:0)):String(v)
  const shown=labels.filter(l=>list.filter(c=>c.dcf.inputs.some(x=>x.label===l&&x.value!==null)).length>=2)
  const t=data.teamDcf.companies
  const market=ASSUMPTION_IDS.map(id=>data.assumptions.find(a=>a.id===id)).filter(Boolean)
  return <>
    <Card title="Conventions" note="Same for every group.">
      <Table head={['Item','Value']} rows={[
        ['Balance sheet date',data.meta.dcfBalanceSheetDate],['Valuation date',data.meta.dcfValuationDate],['Share price date',data.meta.priceDate],['Forecast','2026 to 2035, terminal value at the end of 2035'],
        ['Scenario weights',data.market.scenarios.map(s=>`${s.name} ${pct(s.weight,0)}`).join(' · ')]]}/></Card>
    <Card title="Market inputs shared by the models" note="F = fact or reported figure · E = estimate or model output · O = judgement or assumption">
      <Table head={['Assumption','Value','Status','Note']} rows={market.map(a=>[a!.label,/years/i.test(a!.label)?String(a!.value):pct(a!.value,2),<Badge status={a!.status}/>,a!.note])}/></Card>
    <Card title="Long-term growth, discount rate and projection factors" note="From the team DCF of each group. Growth = inflation of the currency, normalised with the volume trend.">
      <Table head={['Company','Inflation','Volume trend','Long-term growth','WACC (before supplement)','Risk supplement','EBITDA factor','Scenario factor','EV ÷ equity']} wrap rows={list.map(c=>{const x=t[c.id];return [BREWER_NAMES[c.id],pct(x.inflation,2),pct(x.volumeTrend,2),pct(x.terminalGrowth,2),pct(x.waccBefore,2),pct(x.riskSupplement,2),num(x.ebitdaFactor,3),num(x.scenarioFactor,3),num(x.evOverEquity,2)]})}/></Card>
    <Card title="Inputs of each DCF model" note="Taken from each company's model. Only inputs found in at least two models are listed; a dash means this model has no such input; the definitions differ between the two regional models (AB InBev, Heineken) and the segment models.">
      <Table head={['Input',...list.map(c=>BREWER_NAMES[c.id])]} wrap rows={shown.map(l=>[l,...list.map(c=>{const i=c.dcf.inputs.find(x=>x.label===l);return i?fmt(l,i.value):'–'})])}/></Card>
  </>
}

function Example({data,onOpen}:{data:Valuation; onOpen:(id:string|null)=>void}) {
  const [id,setId]=useState('heineken')
  const c:Company=data.companies[id], d=c.dcf, t=data.teamDcf.companies[id], cur=c.valuation.valuationCurrency
  const explicit=d.units.map(u=>u.pv.reduce((a,b)=>a+b,0)), terminal=d.units.map(u=>u.pvTerminal)
  const head=d.headOffice, headPv=head.pv.reduce((a,b)=>a+b,0)
  const ev=enterpriseValue(d), u=d.units[0]
  const iEv=d.bridge.findIndex(b=>b.label.startsWith('Enterprise value')), iEq=d.bridge.findIndex(b=>b.label.startsWith('Equity value at'))
  const last=d.bridge[d.bridge.length-1].value, before=d.bridge[iEq].value
  const n1=(v:number|undefined)=>v===undefined?'–':num(v,1)
  const dividends=d.dividendsSinceBalanceDate
  const perShare=last/d.sharesMillion/d.fxPerValueUnit
  const impliedKe=d.rollForwardFactor**(365/days(d.balanceSheetDate,d.valuationDate))-1
  const step=(label:string,formula:string,value:string,cls=''):React.ReactNode[]=>[label,<F>{formula}</F>,<span className={cls}>{value}</span>]
  return <>
    <Card title="Pick a company" note="Every figure comes from the file. Nothing is re-estimated here, except the recomputation of the enterprise value, which is a check.">
      <label className="map-select-label">Company<select aria-label="Company" value={id} onChange={e=>setId(e.target.value)}>{ORDER.map(k=><option key={k} value={k}>{BREWER_NAMES[k]}</option>)}</select></label>
      <button className="val-link" onClick={()=>onOpen(id)}>Open the full valuation sheet</button></Card>
    <Card title={`${BREWER_NAMES[id]} · first region or segment: ${u.name}`} note={`Amounts in ${d.unit}. The first year of the forecast is ${u.years[0]}.`}>
      <Table head={['Step','Formula','Result']} wrap rows={[
        step('Free cash flow '+u.years[0],'FCFF = EBITDA − tax − capex − leases − working capital',`${num(u.ebitda[0],1)} − ${num(u.tax[0],1)} − ${n1(u.capex?.[0])} − ${n1(u.leases?.[0])} − ${n1(u.workingCapital?.[0])} = ${num(u.fcff[0],1)}`),
        step('Discount factor '+u.years[0],'DF = (1 + WACC) ^ −step',`(1 + ${pct(u.wacc[0],2)}) ^ −${d.timeStepYears[0]} = ${num(u.discountFactor[0],4)}`),
        step('Present value '+u.years[0],'PV = FCFF × weight × DF',`${num(u.fcff[0],1)} × ${d.cashFlowWeight[0]} × ${num(u.discountFactor[0],4)} = ${num(u.pv[0],1)}`),
        step('Present value of the explicit flows','Σ PV',num(explicit[0],1)),
        step('Terminal value','FCFF(2035) × (1 + g) / (WACC terminal − g)',`${num(u.terminalFcff,1)} × (1 + ${pct(d.terminalGrowth,2)}) / (${pct(u.terminalWacc,2)} − ${pct(d.terminalGrowth,2)}) = ${num(u.terminalValue,1)}`),
        step('Present value of the terminal value','TV × DF(2035)',`${num(u.terminalValue,1)} × ${num(u.discountFactor[u.discountFactor.length-1],4)} = ${num(u.pvTerminal,1)}`)]}/></Card>
    <Card title="Enterprise value, then equity, then value per share" note={`Balance sheet ${d.balanceSheetDate}, valuation date ${d.valuationDate}. Amounts in ${d.unit}.`}>
      <Table head={['Step','Formula','Result']} wrap rows={[
        ...d.units.map((x,i)=>[x.name,<F>PV explicit + PV terminal</F>,`${num(explicit[i],0)} + ${num(terminal[i],0)} = ${num(explicit[i]+terminal[i],0)}`]),
        ['Head office and unallocated costs',<F>PV explicit + PV terminal</F>,`${num(headPv,0)} + ${num(head.pvTerminal,0)} = ${num(headPv+head.pvTerminal,0)}`],
        step('Enterprise value (recomputed)','Σ all lines',`${num(ev,0)}  (model: ${num(d.enterpriseValueModel,0)})`),
        ...d.bridge.slice(iEv+1,iEq).map(b=>[b.label,'',num(b.value,0)]),
        step('Equity at the balance sheet date','EV − net debt − pensions − minorities + associates',num(before,0)),
        step('Roll-forward factor','(1 + cost of equity) ^ (days / 365)',`${num(d.rollForwardFactor,4)}  (cost of equity implied: ${pct(impliedKe,2)})`),
        step('Dividends paid since the balance sheet','',`− ${num(dividends,0)}`),
        step('Equity at the valuation date','Equity × factor − dividends',`${num(before,0)} × ${num(d.rollForwardFactor,4)} − ${num(dividends,0)} = ${num(last,0)}`),
        step('Value per share',`Equity / ${num(d.sharesMillion,1)} million shares`,`${num(perShare,2)} ${cur}`)]}/></Card>
    <Card title="From this value to the retained value" note="The year-by-year sheet follows the structure of the earlier model (v13). The December update normalises it and values the end of 2035 with the exit multiple. The two steps below are the ones listed in the file; the file does not store every intermediate line of that update.">
      <Table head={['Step','Value']} wrap rows={[
        ['Value per share of the year-by-year DCF',`${num(c.valuation.value,2)} ${cur}`],
        ['Perpetual-growth value of the team DCF (after normalisation)',`${num(t.gordonPerShare,2)} ${cur}`],
        ['Exit-multiple value of the team DCF (after normalisation)',`${num(t.exitPerShare,2)} ${cur}`],
        ['EBITDA 2025: model / Yahoo / factor',`${num(t.ebitda2025Model,0)} / ${num(t.ebitda2025Yahoo,0)} / ${num(t.ebitdaFactor,3)}`],
        ['Scenario factor (moderate scenario)',num(t.scenarioFactor,3)],
        ['Retained value (exit multiple, after scenario)',<strong>{num(c.valuation.final.value,2)} {cur}</strong>],
        [`Share price on ${data.meta.priceDate}`,`${num(c.valuation.price,2)} ${cur}`],
        ['Upside',<span className={tone(c.valuation.final.upside)}>{signed(c.valuation.final.upside)} · {c.valuation.final.verdict}</span>]]}/></Card>
    <Card title="Twelve variants of this value" note={`Order: ${data.teamDcf.variantLabels.map((l,i)=>`V${i+1} ${l}`).join(' · ')}. Value per share, ${cur}.`}>
      <Table head={data.teamDcf.variantLabels.map((_,i)=>`V${i+1}`)} rows={[t.variantsPerShare.map(v=><span className={tone(v/c.valuation.price-1)}>{num(v,2)}</span>)]}/></Card>
  </>
}
