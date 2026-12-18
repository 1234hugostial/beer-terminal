import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { enterpriseValue, pairStats, whatIfValue } from '../src/valuationMath.ts'

const read=name=>JSON.parse(readFileSync(new URL(`../public/data/${name}`,import.meta.url),'utf8'))
const data=read('valuation.json'), companies=read('companies.json')
const near=(a,b,tolerance,message)=>assert.ok(Math.abs(a-b)<=tolerance,`${message}: ${a} vs ${b}`)

test('recalculated enterprise value is within 0.01% of the model',()=>{
  for(const [id,c] of Object.entries(data.companies)){
    near(enterpriseValue(c.dcf)/c.dcf.enterpriseValueModel,1,1e-4,id)
    assert.equal(whatIfValue(c.dcf,c.valuation.value,0,c.dcf.terminalGrowth),c.valuation.value)
  }
})

test('control values of the nine DCFs',()=>{
  const expected={abi:[70.76,0.2,3.7],heineken:[75.06,-11.2,-2.6],carlsberg:[1341.89,30.5,17.9],asahi:[2709.89,51.0,20.6],kirin:[1708.42,-43.6,-23.8],constellation:[114.28,-17.1,-7.4],molson_coors:[76.72,110.0,84.0],royal_unibrew:[966.53,94.7,60.6],cr_beer:[73.34,266.2,135.0]}
  assert.deepEqual(Object.keys(data.companies).sort(),Object.keys(expected).sort())
  for(const [id,[value,base,median]] of Object.entries(expected)){
    const v=data.companies[id].valuation
    near(v.value,value,0.005,id); near(v.upsideBase*100,base,0.051,id); near(v.upsideMedian*100,median,0.051,id)
  }
})

test('pair formulas reproduce the 50/50 figures',()=>{
  const get=id=>data.assumptions.find(a=>a.id===id).value
  const rates={cash:get('cashRate'),borrowFee:get('borrowFee'),financingSpread:get('financingSpread')}
  assert.equal(data.longShort.pairs.length,36)
  for(const p of data.longShort.pairs){
    const s=pairStats(p,0.5,1,rates)
    near(s.expectedReturn,p.return5050,5e-5,p.label); near(s.volatility,p.vol5050,5e-5,p.label); near(s.sharpe,p.sharpe5050,5e-4,p.label)
  }
})

test('funnel and company identifiers',()=>{
  assert.deepEqual(data.longShort.funnel.map(f=>f.pairs),[36,18,15,12,3,3])
  assert.equal(data.longShort.pairs.filter(p=>p.eligible).length,3)
  for(const id of Object.keys(data.companies))assert.ok(companies.entities[id],id)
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

const { study, retainedValue, scenarioPnl, outlook }=await import('../src/investMath.ts')
const rule=id=>data.assumptions.find(a=>a.id===id).value
const rates={cash:rule('cashRate'),borrowFee:rule('borrowFee'),financingSpread:rule('financingSpread')}
const rules={...rates,upsideCap:rule('upsideCap'),years:rule('convergenceYears'),minVariants:rule('minVariants'),maxRevenueRatio:3}
const run=(weighting,scenario)=>{
  const list=Object.values(data.companies).map(c=>({id:c.id,price:c.valuation.price,costOfEquity:c.valuation.costOfEquity,volatility:c.valuation.volatility,comparable:c.valuation.final.comparable,revenueEur:c.valuation.final.revenueEur,
    values:c.valuation.final.scenarioValues[scenario],variantUpsides:c.valuation.final.variantUpsides[scenario]}))
  const {ids,matrix}=data.statistics.correlation
  return study(list,(a,b)=>matrix[ids.indexOf(a)][ids.indexOf(b)],weighting,rules)
}

test('retained values come from the team DCF alone',()=>{
  for(const [id,c] of Object.entries(data.companies))near(retainedValue(c.valuation.final.scenarioValues.moderate,'dcf')/c.valuation.final.value,1,1e-5,id)
})

test('sensitivity base case equals the retained upsides',()=>{
  for(const [id,c] of Object.entries(data.companies))near(data.sensitivity.base.up[id],c.valuation.final.upside,2e-3,id)
  assert.ok(data.sensitivity.tornado.length>=10)
})

test('the choice test returns the stored recommended pair and respects the size rule',()=>{
  const s=run('dcf','moderate'), top=s.admissible[0], {long,short}=data.longShort.chosen
  assert.equal(`${top.long}/${top.short}`,`${long}/${short}`); assert.equal(s.strictRule,true)
  assert.ok(top.revenueRatio<=3)
  assert.ok(s.pairs.filter(p=>p.revenueRatio>3).every(p=>!p.strict))
  for(const p of data.longShort.pairs)near(s.pairs.find(q=>(q.long===p.long&&q.short===p.short))?.revenueRatio??p.revenueRatio,p.revenueRatio,p.revenueRatio*1e-3,p.label)
})

test('simulator agrees with the stored pair',()=>{
  const {long,short}=data.longShort.chosen
  const pair=data.longShort.pairs.find(p=>p.long===long&&p.short===short)
  const position={capital:100000,longShare:.5,size:1,months:12}
  near(outlook(pair,position,rates).gain,100000*pair.return5050,10,'gain')
  near(scenarioPnl(position,0,0,rates).total,100000*(rates.cash-rates.borrowFee*.5),.01,'flat market')
  near(scenarioPnl(position,.1,-.1,rates).total-scenarioPnl(position,0,0,rates).total,10000,.01,'spread')
})

test('DCF page identities: roll-forward, per share and EV',()=>{
  for(const [id,c] of Object.entries(data.companies)){
    const d=c.dcf, b=d.bridge, eq=b.find(x=>x.label.startsWith('Equity value at')).value, last=b[b.length-1].value
    near(eq*d.rollForwardFactor-d.dividendsSinceBalanceDate,last,Math.abs(last)*1e-4,id+' roll-forward')
    near(last/d.sharesMillion/d.fxPerValueUnit,c.valuation.value,0.01,id+' per share')
    const lines=b.slice(0,b.findIndex(x=>x.label.startsWith('Enterprise value'))).reduce((s,x)=>s+x.value,0)
    near(lines,d.enterpriseValueModel,Math.abs(lines)*1e-3,id+' EV lines')
  }
})
