// Automatic reading of a headline. Only the title is read, never the article.
export type Tone = 'positive'|'negative'|'unclear'
export type Theme = { id:string; name:string; pattern:RegExp; means:string; lever:string }

// Names that identify a listed brewer without ambiguity.
const NAMES:Record<string,RegExp>={
  abi:/\b(AB InBev|A-B InBev|ABI|Anheuser[- ]Busch|Budweiser(?! APAC| Brewing Company APAC| Budvar)|Bud Light|Michelob|Stella Artois|Cutwater)\b/,
  heineken:/\b(Heineken|Amstel|Birra Moretti|Desperados|Dos Equis|Lagunitas)\b/,
  carlsberg:/\b(Carlsberg|Tuborg|Kronenbourg|Britvic)\b/,
  asahi:/\b(Asahi|Peroni|Pilsner Urquell|Grolsch)\b/,
  kirin:/\b(Kirin|Lion Nathan|New Belgium|Bell['’]s Brewery)\b/,
  constellation:/\b(Constellation( Brands)?|Modelo|Corona (Extra|Beer|Premier)|Pacifico)\b/,
  molson_coors:/\b(Molson Coors|Coors|Miller Lite|Blue Moon)\b/,
  royal_unibrew:/\bRoyal Unibrew\b/,
  cr_beer:/\b(China Resources|CR Beer|Snow Beer)\b/,
  ambev:/\bAmbev\b/,
  bud_apac:/\b(Budweiser APAC|Bud APAC)\b/,
  tsingtao:/\bTsingtao\b/,
  boston_beer:/\b(Boston Beer|Samuel Adams|Sam Adams|Twisted Tea|Truly)\b/,
}

export const THEMES:Theme[]=[
  {id:'sales',name:'Sales and demand',pattern:/\b(sales|scans?|volumes?|demand|Circana|consumption|consumers?|slump|shipments?|depletions?)\b/i,means:'How much beer is sold moves revenue directly, and margins too because breweries have high fixed costs.',lever:'Volume and price/mix in the revenue forecast'},
  {id:'deal',name:'Deals and ownership',pattern:/\b(M&A|merger|acqui\w+|takeover|buys?|sells?|stake|joint venture|JV|alliance|divest\w*)\b/i,means:'A deal can add or remove revenue and debt. What matters is the price paid and whether the savings are real.',lever:'Scope, net debt and the equity bridge'},
  {id:'costs',name:'Inputs, supply and trade',pattern:/\b(hops?|barley|malt|aluminium|aluminum|packaging|tariffs?|costs?|supply|inflation|strike)\b/i,means:'Higher input costs or supply problems squeeze the margin unless the brewer can raise prices.',lever:'EBITDA margin'},
  {id:'risk',name:'Regulation, legal and reputation',pattern:/\b(sanction\w*|ban\w*|court|lawsuit|sued|regulat\w+|watchdog|tax\w*|duty|probe|investigat\w+|recall|cyber\w*|health warning)\b/i,means:'Legal or reputation risk can cost money once and can also make investors ask for a higher return.',lever:'One-off costs and the discount rate (WACC)'},
  {id:'mix',name:'New drinks and consumer shift',pattern:/\b(non-?alc\w*|alcohol-free|no\/low|RTDs?|THC|seltzer|craft|premium\w*|wellbeing|GLP-1)\b/i,means:'Drinkers moving between categories changes which brewers grow. Premium and alcohol-free brands usually support price.',lever:'Price/mix and long-term growth'},
  {id:'distress',name:'Closures and financial trouble',pattern:/\b(receiver\w*|bankrupt\w*|closes?|closure|shuts?|layoffs?|loans?|write-?down|insolv\w+)\b/i,means:'Trouble at a producer shows pressure in its market. Larger brewers can gain shelf space from a smaller one that leaves.',lever:'Market share'},
  {id:'results',name:'Results and management',pattern:/\b(results|earnings|profit|guidance|outlook|forecast|CEO|CFO|chief executive|dividend|buyback)\b/i,means:'Results and leadership changes update what investors expect for the coming years.',lever:'The whole forecast'},
]

const NEGATIVE=/\b(decline\w*|falls?|fell|drop\w*|down|slump\w*|hit|damage|loss\w*|unpaid|sanction\w*|halts?|closes?|closure|cuts?|red|warns?|sued|recall|cyber\w*|receiver\w*|bankrupt\w*|write-?down|defy\w*|slow)\b/i
const POSITIVE=/\b(grows?|growth|rises?|rose|up|gains?|green|record|clears?|approv\w+|launch\w*|wins?|improved|boost\w*|expands?)\b/i
export function tone(title:string):Tone {
  const bad=NEGATIVE.test(title), good=POSITIVE.test(title)
  return bad===good?'unclear':bad?'negative':'positive'
}

// Markets named in a headline, with the listed brewers that sell a lot there.
const MARKETS:[string,RegExp,string[]][]=[
  ['United States',/\b(US|U\.S\.|America\w*|Circana|C-Stores?|Vermont|craft)\b/,['abi','constellation','molson_coors','heineken','boston_beer']],
  ['China',/\b(China|Chinese|Xinjiang)\b/,['cr_beer','tsingtao','bud_apac','carlsberg']],
  ['Europe',/\b(Europe\w*|German\w*|UK|Britain|French|France|Belgi\w+|EU)\b/,['heineken','carlsberg','abi','royal_unibrew']],
]

export type Exposure = { id:string; direct:boolean; why:string }
export function analyse(title:string) {
  const direct:Exposure[]=Object.entries(NAMES).filter(([,p])=>p.test(title)).map(([id])=>({id,direct:true,why:'Named in the headline'}))
  const themes=THEMES.filter(t=>t.pattern.test(title))
  // Without a named brewer, a beer headline about a market concerns those that sell there.
  const aboutBeer=/\b(beers?|brew\w*|lager|Circana)\b/i.test(title)
  const indirect:Exposure[]=[]
  if(!direct.length&&aboutBeer)for(const [market,pattern,ids] of MARKETS)if(pattern.test(title))
    for(const id of ids)if(!indirect.some(x=>x.id===id))indirect.push({id,direct:false,why:`Sells in the market concerned (${market})`})
  return {themes, tone:tone(title), exposed:direct.length?direct:indirect}
}
