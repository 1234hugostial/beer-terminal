import { useState } from 'react'
import { Bridge, Flows, Gap, Steps, WaccGrid, money } from './Valuation'
import { Card, Header, Table, Tabs, num, pct, signed, useModel, type Company, type Model } from './valuationData'

const TABS=['Summary','From today to our DCF','WACC and g','Worked example','How it works'] as const

export default function DcfPage({onOpen}:{onOpen:(id:string|null)=>void}) {
  const {data,failed}=useModel()
  const [tab,setTab]=useState<typeof TABS[number]>('Summary')
  const [id,setId]=useState<string|null>(null)
  if(!data)return <main className="report"><p>{failed?'The valuation data could not load.':'Loading DCF…'}</p></main>
  const c=data.companies[id??data.chosen.long]
  const picker=<Card title="Pick a company"><div className="val-picker"><label className="map-select-label">Company<select aria-label="Company" value={c.id} onChange={e=>setId(e.target.value)}>{Object.values(data.companies).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <button className="val-link" onClick={()=>onOpen(c.id)}>Open the full sheet</button></div></Card>
  return <main className="report">
    <Header data={data} eyebrow="Discounted cash flow · eight brewers" title="Our DCF"/>
    <Tabs value={tab} items={TABS} onChange={setTab}/>
    {tab==='Summary'&&<Summary data={data} onOpen={onOpen}/>}
    {tab==='From today to our DCF'&&<>{picker}<Steps data={data} c={c}/><AllSteps data={data}/></>}
    {tab==='WACC and g'&&<>{picker}<WaccGrid data={data} c={c}/><Rates data={data}/></>}
    {tab==='Worked example'&&<>{picker}<Example c={c}/><Flows c={c}/><Bridge c={c}/></>}
    {tab==='How it works'&&<div className="dcf-text"><Formulas/></div>}
  </main>
}

const byDcf=(data:Model)=>Object.values(data.companies).sort((a,b)=>b.upside.dcf-a.upside.dcf)

function Summary({data,onOpen}:{data:Model; onOpen:(id:string)=>void}) {
  const list=byDcf(data)
  return <>
    <Card title="DCF value per share" note="The DCF is half of the value we keep. Same method for the eight companies. The value is the present value of the cash flows we project, less the debt.">
      <Table head={['Company','Price','Our DCF','Against the price','Value we keep, against the price','EV/EBITDA 2026 at our DCF','EV/EBITDA 2026 in the market']} rows={list.map(c=>[<button className="val-link" onClick={()=>onOpen(c.id)}>{c.name}</button>,money(c,c.price),<strong>{money(c,c.dcfValue)}</strong>,<Gap v={c.upside.dcf}/>,<Gap v={c.upside.kept}/>,`${num(c.evEbitdaOurs,1)}x`,`${num(c.evEbitda,1)}x`])}/></Card>
    <Card title="Growth is not value" note="A company that grows fast can be too expensive, and one that does not grow can be too cheap. What counts is the growth that the price already expects.">
      <Table head={['Company','Sales growth we expect','Sales growth in the price','Difference (points a year)','Our DCF against price']} rows={list.map(c=>[c.name,signed(c.growth),signed(c.growthInPrice),<Gap v={c.growth-c.growthInPrice} digits={1}/>,<Gap v={c.upside.dcf}/>])}/></Card>
  </>
}

function AllSteps({data}:{data:Model}) {
  return <Card title="The same steps for the eight companies (% of the share price)">
    <Table head={['Company','Our DCF',...data.stepLabels]} rows={byDcf(data).map(c=>[c.name,<strong><Gap v={c.upside.dcf}/></strong>,...c.steps.map(v=><Gap v={v}/>)])}/></Card>
}

function Rates({data}:{data:Model}) {
  const list=byDcf(data)
  return <>
    <Card title="How we get each WACC" note="The asset beta is the same for all, because they do the same business. The debt, the tax and the countries make the difference. The WACC is an average over the regions of the company.">
      <Table head={['Company','Asset beta','Debt / value','Equity beta','Tax','Net debt / EBITDA','Credit spread','WACC 2027','WACC 2035','WACC 2050']} rows={list.map(c=>{const w=c.waccParts;return [c.name,num(w.assetBeta,3),pct(w.debtWeight,0),num(w.equityBeta,2),pct(w.tax,0),`${num(w.leverage,1)}x`,pct(w.creditSpread),pct(c.wacc),pct(w.later[1]),pct(w.later[2])]})}/></Card>
    <Card title="Our g and the g in the price" note="Our g is not typed by hand. It is the constant growth after 2035 that gives the same value as our cash flows to 2100.">
      <Table head={['Company','WACC after 2035','Our g','g in the price','Our DCF against price']} rows={list.map(c=>[c.name,pct(c.waccLong),pct(c.g),pct(c.gInPrice),<Gap v={c.upside.dcf}/>])}/></Card>
  </>
}

const F=({children}:{children:string})=><code className="dcf-formula">{children}</code>

function Example({c}:{c:Company}) {
  const y=c.history.find(h=>h.year===2027)!, d=c.dcfYears, ev=c.bridge[0]
  return <Card title={`${c.name}: the first year, then all years · ${c.unit}`} note="Cash flows arrive in the middle of the year, so the first one is discounted for half a year.">
    <Table wrap head={['Step','Formula','Result']} rows={[
      ['Sales 2027',<F>beer market × market share × price and mix, region by region</F>,num(y.revenue)],
      ['EBITDA 2027',<F>sales × EBITDA margin</F>,`${num(y.revenue)} × ${pct(y.ebitda!/y.revenue!)} = ${num(y.ebitda)}`],
      ['Free cash flow 2027',<F>EBITDA − tax − investment − leases − working capital</F>,num(d.fcff[0])],
      ['Value today of 2027',<F>FCFF / (1 + WACC) ^ 0.5, region by region</F>,`${num(d.fcff[0])} at a WACC of ${pct(d.wacc[0])} = ${num(d.pv[0])}`],
      ['Enterprise value',<F>sum of all years to 2100, and a small part after</F>,num(ev.value)],
      ['Value per share',<F>(enterprise value − debt and other claims) / shares</F>,money(c,c.dcfValue)],
      ['Against the price',<F>value / price − 1</F>,`${num(c.dcfValue,2)} / ${num(c.price,2)} − 1 = ${signed(c.upside.dcf)}`]]}/></Card>
}

const FORMULAS:[string,string,string][]=[
  ['1. Beer market','volume = population × litres per person','14 regions, four scenarios, to 2100.'],
  ['2. Sales','sales = volume × market share × price and mix','Each company loses or gains share in each region. This is why companies react differently to the same market.'],
  ['3. EBITDA','EBITDA = sales × margin','The margin changes with prices, input costs, fixed costs and savings plans.'],
  ['4. Free cash flow','FCFF = EBITDA − tax on EBIT − investment − leases − working capital','Investment returns to a normal level after big projects.'],
  ['5. Cost of equity','Ke = risk-free rate + beta × equity premium + country risk','Beta = 0.566 × (1 + (1 − tax) × debt / equity).'],
  ['6. WACC','WACC = E/V × Ke + D/V × cost of debt × (1 − tax)','One WACC per region. The cost of debt changes when old loans are replaced.'],
  ['7. Enterprise value','EV = sum of FCFF / (1 + WACC) ^ time','To 2100, with a growth rate that falls little by little after 2035.'],
  ['8. The same value with g','terminal value = FCFF × (1 + g) / (WACC − g)','We solve for g. It lets you compare our DCF with a classic one.'],
  ['9. Value per share','(EV − net debt − hybrids − pensions − minorities + associates) / shares','Balance sheet at the end of 2026.'],
]
function Formulas() {
  return <Card title="The formulas, step by step"><Table wrap head={['Step','Formula','What it means']} rows={FORMULAS.map(([a,f,t])=>[a,<F>{f}</F>,t])}/></Card>
}
