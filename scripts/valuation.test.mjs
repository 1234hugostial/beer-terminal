import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keptUpside, legReturn, newsValue, pairStats, readGrid } from '../src/valuationMath.ts'
import { outlook, scenarioPnl } from '../src/investMath.ts'

const read=name=>JSON.parse(readFileSync(new URL(`../public/data/${name}`,import.meta.url),'utf8'))
const data=read('model.json'), whatIf=read('whatif.json'), companies=read('companies.json')
const near=(a,b,tolerance,message)=>assert.ok(Math.abs(a-b)<=tolerance,`${message}: ${a} vs ${b}`)
const list=Object.values(data.companies), {long,short}=data.chosen
const pair=data.pairs.find(p=>p.long===long&&p.short===short)

test('control values of the eight DCFs (workbook v9)',()=>{
  const expected={abi:[70.16,59.85],heineken:[81.82,75.29],carlsberg:[1013,1008.74],asahi:[1778.5,1901.24],constellation:[132.95,162.64],molson_coors:[36.48,47.12],royal_unibrew:[479.4,639.6],cr_beer:[22.96,32.65]}
  assert.deepEqual(Object.keys(data.companies).sort(),Object.keys(expected).sort())
  for(const [id,[price,value]] of Object.entries(expected)){near(data.companies[id].price,price,.005,id);near(data.companies[id].dcfValue,value,.006,id)}
})

test('the value is half DCF, half multiples',()=>{
  for(const c of list){
    near(c.dcfValue/c.price-1,c.upside.dcf,2e-5,c.id)
    near(c.value/c.price-1,c.upside.kept,2e-6,c.id)
    near(keptUpside(c.upside.dcf,c.upside.evEbitda,c.upside.pe),c.upside.kept,2e-6,c.id+' weights')
    c.scenarios.forEach((u,i)=>near(keptUpside(c.dcfScenarios[i],c.upside.evEbitda,c.upside.pe),u,2e-4,c.id+' scenario '+i))
    near(c.scenarios[0],c.upside.kept,2e-6,c.id+' base scenario')
    near(c.steps.reduce((a,b)=>a+b,0),c.upside.dcf,1e-5,c.id+' steps')
    near(c.waccGrid[2][2],c.upside.dcf,2e-5,c.id+' centre of the WACC grid')
    near(c.bridge.slice(0,-1).reduce((a,b)=>a+b.perShare,0),c.dcfValue,c.dcfValue*1e-4,c.id+' bridge')
  }
})

test('pair formulas reproduce the 22 pairs of the workbook',()=>{
  assert.equal(data.pairs.length,22)
  assert.ok(data.pairs.every(p=>!p.label.includes('AB InBev')||p.label.includes('Heineken')))
  for(const p of data.pairs){
    const s=pairStats(p,.5,data.rates), a=data.companies[p.long], b=data.companies[p.short]
    near(s.expectedReturn,p.return5050,5e-5,p.label); near(s.volatility,p.vol5050,5e-5,p.label); near(s.sharpe,p.sharpe5050,5e-4,p.label)
    near(pairStats(p,p.bestShort,data.rates).sharpe,p.bestSharpe,5e-4,p.label+' best split')
    near(legReturn(a.scenarioMean,a.dividendYield),p.returnLong,2e-5,p.label+' long'); near(legReturn(b.scenarioMean,b.dividendYield),p.returnShort,2e-5,p.label+' short')
    near(100*(p.upsideLong-p.upsideShort),p.gap,2e-3,p.label+' gap')
  }
})

test('the chosen pair and its tests are consistent',()=>{
  assert.ok(pair)
  assert.ok(pair.rules)
  near(data.chosen.scenarios.reduce((a,s)=>a+s.weight*s.ret,0),pair.return5050,2e-5,'weighted scenarios')
  near(data.chosen.scenarios[0].gap,pair.gap,2e-3,'base gap')
  assert.equal(long,'molson_coors'); assert.equal(short,'carlsberg')
  near(pair.sharpe5050,1.05,.005,'Sharpe'); near(pair.return5050,.1804,.0005,'return')
  for(const id of Object.keys(data.companies))assert.ok(companies.entities[id],id)
})

test('what-if grids start from the DCF and move the right way',()=>{
  for(const id of [long,short]){
    const g=whatIf[id], at=s=>readGrid(g,s), base=at({})
    assert.equal(g.grid.length,g.axes.reduce((n,a)=>n*a[1].length,1))
    near(base,100*data.companies[id].upside.dcf,.06,id)
    assert.ok(at({wacc:1})<base&&at({g:1})>base&&at({price:-1})<base&&at({margin:1})>base,id)
    near(at({price:.25}),(at({price:0})+at({price:.5}))/2,1e-6,id+' between two points')
  }
})

test('effect of news on a DCF',()=>{
  for(const c of list){
    const input={price:c.price,value:c.dcfValue,enterprisePerShare:c.bridge[0].perShare,minorityPerShare:c.bridge.find(b=>b.label==='Minority interests').perShare,shifts:data.gridShifts,upsideByWacc:c.waccGrid.map(r=>r[2])}
    near(newsValue(input,0,0),c.dcfValue,c.dcfValue*2e-5,c.id)
    assert.ok(newsValue(input,.05,0)> c.dcfValue&&newsValue(input,0,.005)<c.dcfValue)
  }
})

test('simulator agrees with the stored pair',()=>{
  const position={capital:100000,longShare:.5,months:12}
  near(outlook(pair,position,data.rates).gain,100000*pair.return5050,10,'gain')
  near(scenarioPnl(position,0,0,data.rates).total,100000*(data.rates.cash-data.rates.borrowFee*.5),.01,'flat market')
  near(scenarioPnl(position,.1,-.1,data.rates).total-scenarioPnl(position,0,0,data.rates).total,10000,.01,'gap')
})

test('revenue by continent adds up to 100% for every group and for the sector',async()=>{
  const { revenueZones, SECTOR, RULES }=await import('../src/revenueZones.ts')
  const library=read('library.json')
  const continents=JSON.parse(readFileSync(new URL('../src/continents.json',import.meta.url),'utf8'))
  for(const id of ['all',...Object.keys(RULES)]){
    const z=revenueZones(companies.entities,library.countries,continents,id)
    assert.ok(z,id)
    near(Object.values(z.shares).reduce((a,b)=>a+b,0),1,1e-9,id)
    assert.equal(z.shares.Antarctica,0)
  }
  assert.ok(!SECTOR.includes('ambev')&&!SECTOR.includes('bud_apac'))
})

test('headline reading finds the right brewers and stays silent otherwise',async()=>{
  const { analyse }=await import('../src/newsAnalysis.ts')
  const ids=t=>analyse(t).exposed.map(e=>e.id)
  assert.deepEqual(ids('Carlsberg hops tied to US-sanctioned Xinjiang entity'),['carlsberg'])
  assert.equal(analyse('Carlsberg hops tied to US-sanctioned Xinjiang entity').tone,'negative')
  assert.deepEqual(ids('Sapporo Most Improved While Constellation Turns Red'),['constellation'])
  assert.ok(analyse('Beer Kicks Off December in the Green, per Circana Weekly Scans').exposed.every(e=>!e.direct))
  assert.deepEqual(ids('Oat dairy overcapacity triggers write-down at Raisio'),[])
})
