// Adds revenue shares by continent (from the company regions) to valuation.json, used by the Long/Short zone sensitivities.
import { readFileSync, writeFileSync } from 'node:fs'
const read=f=>JSON.parse(readFileSync(new URL(`../public/data/${f}`,import.meta.url),'utf8'))
const continents=JSON.parse(readFileSync(new URL('../src/continents.json',import.meta.url),'utf8'))
const { revenueZones, CONTINENTS }=await import('../src/revenueZones.ts')
const companies=read('companies.json'), library=read('library.json'), data=read('valuation.json')
data.zoneShares={}
for(const id of Object.keys(data.companies)){
  const z=revenueZones(companies.entities,library.countries,continents,id)
  if(z)data.zoneShares[id]={shares:Object.fromEntries(CONTINENTS.map(c=>[c,Math.round(z.shares[c]*1e4)/1e4])),unplaced:Math.round(z.unplaced*1e4)/1e4,estimated:Math.round(z.estimated*1e4)/1e4}
}
writeFileSync(new URL('../public/data/valuation.json',import.meta.url),JSON.stringify(data))
console.log(Object.entries(data.zoneShares).map(([k,v])=>k+' '+Object.entries(v.shares).filter(e=>e[1]>0.01).map(e=>e[0].slice(0,4)+Math.round(e[1]*100)).join(' ')).join('\n'))
