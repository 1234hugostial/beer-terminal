// Estimated revenue by continent. Brewers report their own regions, so mixed regions are split.
export const CONTINENTS=['Africa','Antarctica','Asia','Europe','North America','South America','Oceania'] as const
export type Continent = typeof CONTINENTS[number]
type Rows = Record<string,Record<string,string>[]>
type Countries = Record<string,{points:{i:string; y:string; v:string}[]}>

// One continent: the region maps directly. A list of countries: split by their 2024 beer production.
// null: the region cannot be placed on a continent.
type Rule = Continent | string[] | null
export const RULES:Record<string,Record<string,Rule>>={
  abi:{north_america:'North America',middle_americas:['MEX','GTM','HND','SLV','PAN','DOM','COL','PER','ECU'],south_america:'South America',emea:['GBR','BEL','NLD','FRA','ITA','DEU','ZAF','NGA','TZA','UGA','MOZ','BWA','GHA','ZMB'],asia_pacific:'Asia',global_export_holding:null},
  heineken:{europe:'Europe',americas:['MEX','BRA'],africa_middle_east:['NGA','ETH','ZAF','COD','EGY','ISR','LBN','JOR'],asia_pacific:['VNM','IND','IDN','KHM','CHN','NZL']},
  carlsberg:{western_europe:'Europe',asia:'Asia',ceei:['POL','SRB','HRV','BGR','UKR','AZE','KAZ','UZB','IND']},
  asahi:{japan_east_asia:'Asia',europe:'Europe',asia_pacific:['AUS','NZL','MYS']},
  kirin:{kirin_brewery:'Asia',lion:'Oceania',new_belgium_us_craft:'North America'},
  constellation:{beer:'North America',wine_spirits:'North America'},
  molson_coors:{americas:'North America',emea_apac:'Europe'},
  royal_unibrew:{northern_europe:'Europe',western_europe:'Europe',international:null},
  cr_beer:{beer:'Asia',baijiu:'Asia'},
  tsingtao:{shandong:'Asia',south_china:'Asia',north_china:'Asia',east_china:'Asia',southeast_china:'Asia',hk_macau_overseas:'Asia'},
  ambev:{brazil:'South America',las:'South America',cac:'North America',canada:'North America'},
  bud_apac:{apac_west:'Asia',apac_east:'Asia'},
}
// Regions that are one continent only as an approximation.
const APPROXIMATE=['molson_coors:americas','molson_coors:emea_apac','constellation:wine_spirits','tsingtao:hk_macau_overseas','abi:asia_pacific']
// Ambev and Budweiser APAC are already inside AB InBev.
export const SECTOR=['abi','heineken','carlsberg','asahi','kirin','constellation','molson_coors','royal_unibrew','cr_beer','tsingtao']
// Units of each currency per euro, rates of 16 December 2026 (valuation file).
const PER_EUR:Record<string,number>={abi:1.0675,heineken:1,carlsberg:7.4753,asahi:172.993,kirin:172.993,constellation:1.0675,molson_coors:1.0675,royal_unibrew:7.4753,cr_beer:7.1607,tsingtao:7.1607}

export type Zones = {
  shares:Record<Continent,number>
  unplaced:number       // share of revenue that no continent can take
  estimated:number      // share of placed revenue that relies on a split or an approximation
  regions:{company:string; region:string; share:number; split:Partial<Record<Continent,number>>|null; approximate:boolean}[]
}

export function revenueZones(entities:Rows,countries:Countries,continents:Record<string,string>,company:string):Zones|null {
  const ids=company==='all'?SECTOR:[company]
  const production=(code:string)=>Number(countries[code]?.points.filter(p=>p.i==='beer_production_hl_barthhaas').sort((a,b)=>Number(b.y)-Number(a.y))[0]?.v??0)
  const amounts=Object.fromEntries(CONTINENTS.map(c=>[c,0])) as Record<Continent,number>
  let total=0, unplaced=0, estimated=0
  const regions:(Zones['regions'][number]&{amount:number})[]=[]
  for(const id of ids)for(const [region,rule] of Object.entries(RULES[id]??{})){
    const row=entities[`${id}:${region}`]?.find(r=>r.metric==='revenue'&&r.period==='FY2025'&&r.value!=='')
    if(!row)continue
    // Amounts are compared only within one company, or converted to euros for the sector.
    const amount=Number(row.value)*(/^(asahi|kirin)$/.test(id)?1000:1)/(company==='all'?PER_EUR[id]:1)
    const approximate=APPROXIMATE.includes(`${id}:${region}`)
    total+=amount
    let split:Partial<Record<Continent,number>>|null=null
    if(typeof rule==='string')split={[rule]:1}
    else if(rule){
      const weight=rule.reduce((sum,code)=>sum+production(code),0)
      if(weight){split={};for(const code of rule){const c=continents[code] as Continent;split[c]=(split[c]??0)+production(code)/weight}}
    }
    if(split){
      for(const [c,w] of Object.entries(split))amounts[c as Continent]+=amount*w!
      if(Array.isArray(rule)&&Object.keys(split).length>1||approximate)estimated+=amount
    }else unplaced+=amount
    regions.push({company:id,region,share:amount,amount,split,approximate})
  }
  if(!total)return null
  const placed=total-unplaced
  return {shares:Object.fromEntries(CONTINENTS.map(c=>[c,amounts[c]/placed])) as Record<Continent,number>,unplaced:unplaced/total,estimated:estimated/placed,
    regions:regions.map(r=>({company:r.company,region:r.region,share:r.amount/total,split:r.split,approximate:r.approximate}))}
}

// Colour by rank: the best continent first. Continents without revenue stay grey.
export const RANK_COLOURS=['#3fae6a','#9ccb5b','#e8c54a','#e0913f','#c4603f','#9a4a3f','#8a8f86']
export function rankColours(shares:Record<Continent,number>) {
  const order=CONTINENTS.filter(c=>shares[c]>0.0005).sort((a,b)=>shares[b]-shares[a])
  return Object.fromEntries(CONTINENTS.map(c=>[c,order.includes(c)?RANK_COLOURS[order.indexOf(c)]:'#46555b'])) as Record<Continent,string>
}
