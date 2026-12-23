import { useEffect, useMemo, useRef, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Command, Moon, Sun, Search, ArrowUpRight, ChevronRight } from 'lucide-react'
import { geoArea, geoCentroid, geoDistance, geoGraticule10, geoOrthographic, geoPath } from 'd3-geo'
import './App.css'
import NewsAnalysisPage from './NewsAnalysis'
import type { NewsItem } from './Library'
import { IndicatorInsights, PresenceInsights, TrendInsights, ZoneInsights } from './MapInsights'
import continents from './continents.json'
import { SECTOR, revenueZones } from './revenueZones'
import LongShortPage from './LongShort'
import DcfPage from './DcfPage'
import ValuationPage, { ValuationCard } from './Valuation'
import { CompanyEvolution, CountryLayers, TRENDS, brandLayer, brandNames, companyLayer, revenueLayer, trendLayer, type LayerMode, type MapLayer } from './Layers'
import { BREWER_NAMES, BrewerData, CompareTable, CountryData, NewsPage, RANGE_LABELS, formatPoint, latest, libraryIndicators, type Companies, type Library } from './Library'

type Slice = {
  countries: Array<{ id:string; name:string; region:string; asOf:string; attractiveness:number|null; t02Intensity:number|null; leader:string|null; leaderPart:number|null; perAdultLiters:number|null; status:string }>
  company: {
    id:string; name:string; ticker:string; listing:string; currency:string; status:string; asOf:string
    revenueUsdBn:number|null; revenueStatus:string; revenueSource:string
    organicRevenueGrowthPct:number|null; growthStatus:string; growthSource:string
    ebitdaUsdBn:number|null; ebitdaStatus:string; ebitdaSource:string|null
    summary:string; bullCase:string; bearCase:string; centralQuestion:string; signals:string[]
    financials:Array<{year:number; revenue:number; status:string; source:string}>
  }
  trend: {
    id:string; name:string; definition:string; status:string; horizon:string
    evidenceFor:string[]; evidenceAgainst:string[]
  }
}
type Source = { id:string; publisher:string; title:string; url:string; publication_date:string; accessed_date:string; verification:string }
type Topology = {
  type:'Topology'
  transform:{scale:[number,number];translate:[number,number]}
  arcs:number[][][]
  objects:{countries:{geometries:Array<{type:string;id:string|number;properties:{name:string};arcs:unknown}>}}
}
type CountryGeometry = { type:'MultiPolygon'; coordinates:number[][][][] }
type CountryShape = { id:string; name:string; geometry:CountryGeometry; x:number; y:number }
type Brand = { id:string; name:string; segment:string; status:string; sourceId:string }
type IndicatorDefinition = {
  id:string; label:string; category:string; unit:string; beerSpecific:boolean
  worldBankCode:string|null; description:string; publisher:string|null; sourceUrl:string|null
}
type IndicatorObservation = {
  countryId:string|null; countryCode:string; countryName:string; year:number; value:number; observationStatus:string|null
}
type GlobalIndicatorDataset = {
  schemaVersion:number; retrievedAt:string|null; provider:string
  indicators:Record<string,{worldBankCode:string;sourceUrl:string;retrievedAt:string;observations:IndicatorObservation[]}>
  notice:string|null
}
type CountryRecord = {
  id:string
  name:string
  priority:'A'|'Key market'|'Summary'
  dataAsOf:string|null
  coverage:string
  status:string
  market:{
    volumeHl:number|null
    valueEur:number|null
    perCapitaLiters:number|null
    cagr10yPct:number|null
    forecast5yPct:number|null
    premiumSharePct:number|null
    alcoholFreeSharePct:number|null
    leader:string|null
    leaderSharePct:number|null
  }
  regulation:{excise:number|null;vat:number|null;minimumPrice:number|null;legalAge:number|null;advertising:string|null;sourceIds:string[]}
  sourceIds:string[]
  dataGaps:string[]
}

const show=(value:number,indicator:string,digits:number)=>indicator==='beer_share_of_alcohol_range'?RANGE_LABELS[Math.round(value)-1]:value.toLocaleString(undefined,{maximumSignificantDigits:digits})
const mapWidth=900
const mapHeight=450
const dataPath=(file:string)=>`${import.meta.env.BASE_URL}data/${file}`
let decodedCountries:CountryShape[]|null=null
let arrivedBy=''

function decodeTopology(topology:Topology):CountryShape[] {
  const {scale,translate}=topology.transform
  const decodedArcs=topology.arcs.map(arc=>{
    let x=0,y=0
    return arc.map(([dx,dy])=>{
      x+=dx;y+=dy
      return [x*scale[0]+translate[0],y*scale[1]+translate[1]] as [number,number]
    })
  })
  const arcCoordinates=(index:number)=>{
    const coordinates=decodedArcs[index<0?~index:index]
    return index<0?[...coordinates].reverse():coordinates
  }
  const ringCoordinates=(indices:number[])=>{
    const coordinates:number[][]=[]
    indices.forEach((index,position)=>{
      const arc=arcCoordinates(index)
      coordinates.push(...(position?arc.slice(1):arc))
    })
    return coordinates
  }
  const geometryPolygons=(geometry:Topology['objects']['countries']['geometries'][number]):number[][][][]=>{
    if(geometry.type==='Polygon')return [(geometry.arcs as number[][]).map(ringCoordinates)]
    if(geometry.type==='MultiPolygon')return (geometry.arcs as number[][][]).map(polygon=>polygon.map(ringCoordinates))
    return []
  }
  return topology.objects.countries.geometries.map(geometry=>{
    const polygons=geometryPolygons(geometry)
    const coordinates=polygons.flat(2)
    const center=coordinates.reduce((sum,point)=>[sum[0]+point[0],sum[1]+point[1]],[0,0])
    const x=coordinates.length?center[0]/coordinates.length:0
    const y=coordinates.length?center[1]/coordinates.length:0
    const name=geometry.properties.name
    const id=String(geometry.id??`name-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`)
    const countryGeometry:CountryGeometry={type:'MultiPolygon',coordinates:polygons}
    return {id,name,geometry:countryGeometry,x,y}
  }).filter(country=>country.name&&country.geometry.coordinates.length).sort((a,b)=>a.name.localeCompare(b.name))
}

// Centre and zoom that frame the country's largest landmass, so overseas territories do not pull the view away.
function focusOf(country:CountryShape) {
  const polygons=country.geometry.coordinates.map(coordinates=>({type:'Polygon' as const,coordinates}))
  const main=polygons.reduce((best,p)=>geoArea(p)>geoArea(best)?p:best)
  const centre=geoCentroid(main)
  const radius=Math.min(1.2,Math.max(...main.coordinates[0].map(point=>geoDistance(centre,point as [number,number]))))
  const baseScale=Math.min(mapWidth*.24,mapHeight*.46)
  return {centre,zoom:Math.max(1,Math.min(14,mapHeight*.38/Math.sin(radius)/baseScale))}
}

function Globe({mode,layer,onCountry,selectedCountry,zoomed=false,indicator,values,indicatorDefinition,year,countryIds}:{mode:'trend'|'brand'|'company'|'revenue'|'indicator';layer:MapLayer|null;onCountry:(country:{id:string;name:string})=>void;selectedCountry:string;zoomed?:boolean;indicator:string;values:Map<string,number>;indicatorDefinition:IndicatorDefinition|null;year:number;countryIds:Map<string,string>}) {
  const [countries,setCountries]=useState<CountryShape[]>(decodedCountries??[])
  const [loadError,setLoadError]=useState(false)
  const [zoom,setZoom]=useState(1)
  const [progress,setProgress]=useState(0)
  const [flight,setFlight]=useState<{lon:number;lat:number;scale:number}|null>(null)
  const flightFrame=useRef(0)
  const moved=useRef(false)
  useEffect(()=>()=>cancelAnimationFrame(flightFrame.current),[])
  const [rotation,setRotation]=useState(0)
  const [latitudeRotation,setLatitudeRotation]=useState(0)
  const [isRotating,setIsRotating]=useState(!zoomed)
  const [speed,setSpeed]=useState(1)
  const [hovered,setHovered]=useState<CountryShape|null>(null)
  const dragging=useRef(false)
  const pointerInside=useRef(false)
  const lastPointer=useRef({x:0,y:0})
  const selected=countries.find(country=>country.id===selectedCountry||country.name===selectedCountry)
  const focus=useMemo(()=>zoomed&&selected?focusOf(selected):null,[zoomed,selected])
  // Fly from a whole-globe view to the selected country.
  useEffect(()=>{
    if(!focus||!selected)return
    const arrived=arrivedBy===selected.name
    arrivedBy=''
    setRotation(0);setLatitudeRotation(0);setZoom(1)
    if(arrived||window.matchMedia('(prefers-reduced-motion: reduce)').matches){setProgress(1);return}
    let frame=0, start=0
    const step=(time:number)=>{
      start||=time
      const t=Math.min(1,(time-start)/1100)
      setProgress(1-Math.pow(1-t,3))
      if(t<1)frame=requestAnimationFrame(step)
    }
    setProgress(0);frame=requestAnimationFrame(step)
    return()=>cancelAnimationFrame(frame)
  },[focus])
  const baseScale=zoom*(focus?1+(focus.zoom-1)*progress:1)
  const scaleFactor=flight?.scale??baseScale
  const baseLongitude=(focus?focus.centre[0]-60*(1-progress):0)+rotation
  const focusLongitude=flight?.lon??baseLongitude
  const focusLatitude=flight?.lat??(focus?focus.centre[1]*progress:0)+latitudeRotation
  const projection=useMemo(()=>geoOrthographic()
    .scale(Math.min(mapWidth*.24,mapHeight*.46)*scaleFactor)
    .translate([mapWidth/2,mapHeight/2])
    .rotate([-focusLongitude,-focusLatitude,0])
    .clipAngle(90)
    .precision(.35),[focusLatitude,focusLongitude,scaleFactor])
  const pathGenerator=useMemo(()=>geoPath(projection),[projection])
  const countryPaths=useMemo(()=>countries.map(country=>({
    country,
    path:pathGenerator(country.geometry)??'',
    value:values.get(countryIds.get(country.name)??country.id)??null
  })),[countries,countryIds,pathGenerator,values])
  const spherePath=pathGenerator({type:'Sphere'})??''
  const graticulePath=pathGenerator(geoGraticule10())??''
  useEffect(()=>{
    if(decodedCountries)return
    fetch(dataPath('countries-110m.json'))
      .then(response=>{if(!response.ok)throw new Error(`Map data request failed: ${response.status}`);return response.json() as Promise<Topology>})
      .then(topology=>{decodedCountries=decodeTopology(topology);setCountries(decodedCountries)})
      .catch(()=>setLoadError(true))
  },[])
  useEffect(()=>{
    if(!isRotating||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    let frame=0
    let last=0
    const animate=(time:number)=>{
      if(!dragging.current&&!pointerInside.current&&time-last>25){
        setRotation(value=>(value+.2*speed)%360)
        last=time
      }
      frame=requestAnimationFrame(animate)
    }
    frame=requestAnimationFrame(animate)
    return()=>cancelAnimationFrame(frame)
  },[isRotating,speed])
  const numericValues=[...values.values()].filter(Number.isFinite)
  const minimum=numericValues.length?Math.min(...numericValues):0
  const maximum=numericValues.length?Math.max(...numericValues):0
  const colorForValue=(value:number|null)=>{
    if(value===null||minimum===maximum)return value===null?'#263e46':'#d99b4d'
    const ratio=(value-minimum)/(maximum-minimum)
    const lightness=76-ratio*48
    return `hsl(35 48% ${lightness}%)`
  }
  const handleWheel=(event:React.WheelEvent<SVGSVGElement>)=>{
    event.preventDefault()
    setZoom(value=>Math.max(zoomed?.2:1,Math.min(4,value+(event.deltaY<0?.2:-.2))))
  }
  // On a world map, fly to the country first, then open its page.
  const choose=(country:CountryShape)=>{
    if(flight||moved.current)return
    const open=()=>onCountry({id:country.id,name:country.name})
    if(zoomed||window.matchMedia('(prefers-reduced-motion: reduce)').matches){open();return}
    const target=focusOf(country), from={lon:focusLongitude,lat:focusLatitude,scale:scaleFactor}
    const turn=((target.centre[0]-from.lon)%360+540)%360-180
    let start=0
    const step=(time:number)=>{
      start||=time
      const t=Math.min(1,(time-start)/900), ease=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2
      setFlight({lon:from.lon+turn*ease,lat:from.lat+(target.centre[1]-from.lat)*ease,scale:from.scale+(target.zoom-from.scale)*ease})
      if(t<1){flightFrame.current=requestAnimationFrame(step);return}
      arrivedBy=country.name
      open()
    }
    setFlight(from);flightFrame.current=requestAnimationFrame(step)
  }
  return <div className={`globe ${zoomed||flight?'globe-zoomed':''}`}>
    <svg viewBox={`0 0 ${mapWidth} ${mapHeight}`} role="group" aria-label="Rotating 3D globe with clickable country borders" onWheel={handleWheel}
      onPointerEnter={()=>{pointerInside.current=true}} onPointerLeave={()=>{pointerInside.current=false}}
      onPointerDown={event=>{dragging.current=true;moved.current=false;lastPointer.current={x:event.clientX,y:event.clientY}}}
      onPointerMove={event=>{if(dragging.current){
        const bounds=event.currentTarget.getBoundingClientRect()
        const deltaX=event.clientX-lastPointer.current.x
        const deltaY=event.clientY-lastPointer.current.y
        if(!moved.current){
          if(Math.hypot(deltaX,deltaY)<5)return
          moved.current=true;event.currentTarget.setPointerCapture(event.pointerId)
        }
        lastPointer.current={x:event.clientX,y:event.clientY}
        setRotation(value=>(value-deltaX/bounds.width*360/scaleFactor+360)%360)
        setLatitudeRotation(value=>((value+deltaY/bounds.height*180/scaleFactor+540)%360)-180)
      }}}
      onPointerUp={()=>{dragging.current=false}} onPointerCancel={()=>{dragging.current=false}}>
      <defs><radialGradient id="ocean"><stop offset="0%" stopColor="#1b2a32"/><stop offset="100%" stopColor="#091116"/></radialGradient></defs>
      <path d={spherePath} fill="url(#ocean)" stroke="#31444b" strokeWidth="1.5"/>
      <path d={graticulePath} fill="none" stroke="#8ba1a5" strokeOpacity=".16" strokeWidth=".65" pointerEvents="none"/>
      {countryPaths.map(({country,path,value})=>{
        const isSelected=country.id===selectedCountry||country.name===selectedCountry
        const key=countryIds.get(country.name)??country.id
        const fill=mode==='indicator'?(value!==null?colorForValue(value):undefined):layer?.fills.get(key)
        return <path key={country.id} d={path} className={`country-shape ${isSelected?'country-selected':''}`}
          style={fill&&!isSelected?{fill}:undefined}
          onPointerEnter={()=>setHovered(country)} onPointerLeave={()=>setHovered(null)}
          onClick={()=>choose(country)} aria-label={country.name} aria-pressed={isSelected} role="button" tabIndex={0}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose(country)}}}/>
      })}
    </svg>
    <div className="globe-controls"><button aria-label="Zoom out" onClick={()=>setZoom(value=>Math.max(zoomed?.2:.85,value-.25))}>−</button><button aria-label="Zoom in" onClick={()=>setZoom(value=>Math.min(4,value+.25))}>+</button><button aria-label={isRotating?'Pause globe rotation':'Resume globe rotation'} onClick={()=>setIsRotating(value=>!value)}>{isRotating?'Ⅱ':'▶'}</button></div>
    {!zoomed&&<label className="globe-speed"><span>Rotation speed <strong>{speed}×</strong></span><input type="range" aria-label="Globe rotation speed" min={0} max={8} step={.5} value={speed} onChange={event=>{setSpeed(Number(event.target.value));setIsRotating(true)}}/></label>}
    <div className="globe-tag"><span className="tag-dot"/>{loadError?'Map data could not load':countries.length?(zoomed&&!selected?'This territory is too small to appear on the map':`${countries.length} countries & territories · drag to rotate · scroll to zoom`):'Loading country boundaries…'}</div>
    {mode==='indicator'&&indicatorDefinition&&<div className="map-legend" aria-label={`${indicatorDefinition.label} color scale for ${year}`}>
      <span>{indicatorDefinition.label} · {year}</span><div><small>{numericValues.length?show(minimum,indicator,3):'No data'}</small><i/><small>{numericValues.length?show(maximum,indicator,3):'Unavailable'}</small></div>
      <small>{values.size} countries · missing values shown in grey</small>
    </div>}
    {mode!=='indicator'&&layer&&<div className="map-legend" aria-label={`${layer.title} legend`}>
      <span>{layer.title}</span>{layer.legend.map(([colour,text])=><small key={text} className="legend-row"><b style={{background:colour}}/>{text}</small>)}
      <small>{layer.note}</small>
    </div>}
    {hovered&&<div className="country-tooltip"><strong>{hovered.name}</strong><span>{mode==='indicator'?`${indicatorDefinition?.label??indicator}: ${values.has(countryIds.get(hovered.name)??hovered.id)?`${show(values.get(countryIds.get(hovered.name)??hovered.id)!,indicator,4)} ${indicatorDefinition?.unit??''} (${year})`:'Not available'}`:`${layer?.title??''}: ${layer?.tips.get(countryIds.get(hovered.name)??hovered.id)??'Not available'}`}</span></div>}
  </div>
}

function StatusBadge({ status }:{status:string}) {
  return <span className={`status status-${status.toLowerCase().replace(/[^a-z]/g,'')}`}>{status}</span>
}

function Metric({label,value,status,source}:{label:string;value:string;status:string;source?:string}) {
  return <div className="metric"><div className="metric-label">{label}</div><div className="metric-value">{value}</div><StatusBadge status={status}/>{source&&<button className="source-link" onClick={()=>document.getElementById(`source-${source}`)?.scrollIntoView({behavior:'smooth'})}>Source</button>}</div>
}

function App() {
  const [slice,setSlice]=useState<Slice|null>(null)
  const [sources,setSources]=useState<Source[]>([])
  const [brands,setBrands]=useState<Brand[]>([])
  const [countryRecords,setCountryRecords]=useState<CountryRecord[]>([])
  const [indicatorDefinitions,setIndicatorDefinitions]=useState<IndicatorDefinition[]>([])
  const [globalIndicatorDataset,setGlobalIndicatorDataset]=useState<GlobalIndicatorDataset|null>(null)
  const [view,setView]=useState<'world'|'countries'|'country'|'company'|'trend'|'compare'|'news'|'valuation'|'dcf'|'longshort'|'analysis'>('world')
  const [newsItem,setNewsItem]=useState<NewsItem|null>(null)
  const [valuationId,setValuationId]=useState<string|null>(null)
  const [mapMode,setMapMode]=useState<LayerMode|'indicator'>('trend')
  const [trendId,setTrendId]=useState('production')
  const [companyId,setCompanyId]=useState('abi')
  const [selectedBrandId,setSelectedBrandId]=useState('Budweiser')
  const [zoneCompany,setZoneCompany]=useState('all')
  const [selectedIndicatorId,setSelectedIndicatorId]=useState('beer_production_hl_barthhaas')
  const [selectedIndicatorCategory,setSelectedIndicatorCategory]=useState('All categories')
  const [selectedYear,setSelectedYear]=useState(2024)
  const [selectedCountry,setSelectedCountry]=useState('Belgium')
  const [countryQuery,setCountryQuery]=useState('')
  const [compareCountries,setCompareCountries]=useState(['Belgium','France','Germany','United States of America'])
  const [theme,setTheme]=useState<'dark'|'light'>('dark')
  const [commandOpen,setCommandOpen]=useState(false)
  const [command,setCommand]=useState('')
  const [library,setLibrary]=useState<Library|null>(null)
  const [companies,setCompanies]=useState<Companies|null>(null)
  const [breweries,setBreweries]=useState<Record<string,Array<Array<string|null>>>|null>(null)
    useEffect(()=>{
    Promise.all([
      fetch(dataPath('vertical-slice.json')).then(r=>r.json()),
      fetch(dataPath('sources.json')).then(r=>r.json()),
      fetch(dataPath('brands.json')).then(r=>r.json()),
      fetch(dataPath('countries.json')).then(r=>r.json()),
      fetch(dataPath('indicators.json')).then(r=>r.json()),
      fetch(dataPath('global-indicators.json')).then(r=>r.json()),
      fetch(dataPath('library.json')).then(r=>r.json()),
      fetch(dataPath('companies.json')).then(r=>r.json())
    ]).then(([data,sourceData,brandData,countryData,indicatorData,globalData,libraryData,companyData]:[Slice,Source[],Brand[],{records:CountryRecord[]},IndicatorDefinition[],GlobalIndicatorDataset,Library,Companies])=>{
      const extra=libraryIndicators(libraryData)
      // Countries covered by the sources but absent from the map still get a profile.
      const byId=new Map(Object.entries(libraryData.countries).map(([code,c])=>[c.mapId??code,c]))
      const known=new Set(countryData.records.map(r=>r.id))
      const template=countryData.records[0]
      const records=[...countryData.records,...[...byId].filter(([id])=>!known.has(id)).map(([id,c])=>({...template,id,name:c.name,priority:'Summary' as const}))].map(r=>{
        const entry=byId.get(r.id)
        if(entry)entry.name=r.name
        const count=new Set(entry?.points.map(p=>p.i)).size
        return {...r,coverage:entry?`${count} indicators${known.has(r.id)?'':' · not drawn on the map'}`:'Geography only',status:entry?'Third-party':'N/A'}
      })
      setSlice(data);setSources(sourceData);setBrands(brandData);setCountryRecords(records);setLibrary(libraryData);setCompanies(companyData)
      setIndicatorDefinitions([...extra.definitions,...indicatorData.filter(d=>d.id!=='beer-volume')])
      setGlobalIndicatorDataset({...globalData,indicators:{...globalData.indicators,...extra.data}})
    })
    fetch(dataPath('breweries.json')).then(r=>r.json()).then(setBreweries)
  },[])
  useEffect(()=>{
    const handler=(event:KeyboardEvent)=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setCommandOpen(true)}
      if(event.key==='/'&&!(event.target instanceof HTMLInputElement)){event.preventDefault();setCommandOpen(true)}
    }
    window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)
  },[])
  const searchResults=useMemo(()=>{
    const query=command.trim().toLowerCase()
    const destinations=[
      {label:'World',detail:'Global overview',action:()=>setView('world')},
      {label:'AB InBev',detail:'EBR: ABI',action:()=>setView('company')},
      {label:'Trends',detail:'Alcohol-free, production, consumption',action:()=>setView('trend')},
      {label:'Compare countries',detail:'Country comparison',action:()=>setView('compare')},
      {label:'Valuation',detail:'Our value of eight brewers',action:()=>{setValuationId(null);setView('valuation')}},
      {label:'DCF',detail:'Steps, WACC and g, worked example',action:()=>setView('dcf')},
      {label:'Long/Short',detail:'Pair trade',action:()=>setView('longshort')},
      ...['abi','heineken','carlsberg','asahi','constellation','molson_coors','royal_unibrew','cr_beer'].map(id=>({label:`Valuation · ${BREWER_NAMES[id]}`,detail:'Valuation sheet',action:()=>{setValuationId(id);setView('valuation')}}))
    ]
    const countries=countryRecords.map(country=>({label:country.name,detail:`Country · ${country.priority}`,action:()=>{setSelectedCountry(country.name);setView('country')}}))
    const items=[...destinations,...countries]
    return query?items.filter(item=>`${item.label} ${item.detail}`.toLowerCase().includes(query)):items.slice(0,8)
  },[command,countryRecords])
  const filteredCountries=useMemo(()=>{
    const query=countryQuery.trim().toLowerCase()
    return countryRecords.filter(country=>!query||country.name.toLowerCase().includes(query)).sort((a,b)=>{
      const priorityOrder=(value:string)=>value==='A'?0:value==='Key market'?1:2
      return priorityOrder(a.priority)-priorityOrder(b.priority)||a.name.localeCompare(b.name)
    })
  },[countryQuery,countryRecords])
  const countryProfile=countryRecords.find(country=>country.name===selectedCountry)
  const selectedIndicator=indicatorDefinitions.find(indicator=>indicator.id===selectedIndicatorId)??null
  const indicatorOptions=useMemo(()=>indicatorDefinitions.filter(indicator=>
    selectedIndicatorCategory==='All categories'||indicator.category===selectedIndicatorCategory
  ),[indicatorDefinitions,selectedIndicatorCategory])
  const indicatorCategories=useMemo(()=>['All categories',...new Set(indicatorDefinitions.map(indicator=>indicator.category))],[indicatorDefinitions])
  const selectedIndicatorSeries=globalIndicatorDataset?.indicators[selectedIndicatorId]
  const indicatorYears=useMemo(()=>[...new Set((selectedIndicatorSeries?.observations??[]).map(observation=>observation.year))].sort((a,b)=>a-b),[selectedIndicatorSeries])
  const activeYear=indicatorYears.includes(selectedYear)?selectedYear:indicatorYears.at(-1)??selectedYear
  const currentIndicatorObservations=useMemo(()=>selectedIndicatorSeries?.observations.filter(observation=>observation.year===activeYear&&observation.countryId)??[],[activeYear,selectedIndicatorSeries])
  const indicatorValues=useMemo(()=>new Map(currentIndicatorObservations.map(observation=>[observation.countryId!,observation.value])),[currentIndicatorObservations])
  const worldAverage=currentIndicatorObservations.length&&selectedIndicatorId!=='beer_share_of_alcohol_range'
    ?currentIndicatorObservations.reduce((sum,observation)=>sum+observation.value,0)/currentIndicatorObservations.length
    :null
  const officialWorldBenchmark=selectedIndicatorSeries?.observations.find(observation=>observation.countryCode==='WLD'&&observation.year===activeYear)?.value??null
  const nameToCountryId=useMemo(()=>new Map(countryRecords.map(country=>[country.name,country.id])),[countryRecords])
  const selectedCountryId=nameToCountryId.get(selectedCountry)
  const countryIndicatorHistory=useMemo(()=>{
    const observations=selectedIndicatorSeries?.observations.filter(observation=>observation.countryId)??[]
    const countryByYear=new Map(observations.filter(observation=>observation.countryId===selectedCountryId).map(observation=>[observation.year,observation.value]))
    const globalByYear=new Map<number,{sum:number;count:number}>()
    observations.forEach(observation=>{
      const current=globalByYear.get(observation.year)??{sum:0,count:0}
      current.sum+=observation.value
      current.count+=1
      globalByYear.set(observation.year,current)
    })
    return [...globalByYear.entries()].sort(([a],[b])=>a-b).map(([year,global])=>({
      year,
      country:countryByYear.get(year)??null,
      world:global.count&&selectedIndicatorId!=='beer_share_of_alcohol_range'?global.sum/global.count:null
    }))
  },[selectedCountryId,selectedIndicatorId,selectedIndicatorSeries])
  useEffect(()=>{
    if(!indicatorYears.includes(selectedYear)&&indicatorYears.length)setSelectedYear(indicatorYears.at(-1)!)
  },[indicatorYears,selectedYear])
  useEffect(()=>{window.scrollTo(0,0)},[view,selectedCountry])
  const openValuation=(id:string|null)=>{setValuationId(id);setView('valuation');window.scrollTo(0,0)}
  if(!slice||!library||!companies)return <main className="loading"><div className="loading-mark">BT</div><p>Loading terminal data…</p></main>
  const zoneName=zoneCompany==='all'?'all listed brewers':BREWER_NAMES[zoneCompany]
  const zones=mapMode==='revenue'?revenueZones(companies.entities,library.countries,continents,zoneCompany):null
  const layer=mapMode==='revenue'?revenueLayer(zones,library,zoneName):mapMode==='trend'?trendLayer(library,trendId):mapMode==='brand'?brandLayer(library,selectedBrandId):mapMode==='company'?companyLayer(library,companyId):null
  const trend=TRENDS.find(t=>t.id===trendId)??TRENDS[0]
  const trendSelect=<label className="map-select-label">Trend<select aria-label="Select trend" value={trendId} onChange={event=>setTrendId(event.target.value)}>{TRENDS.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>

  return (
    <div className={`app theme-${theme}`}>
      <header className="topbar">
        <button className="brand" onClick={()=>setView('world')}><span className="brand-mark">B</span><span>Beer Terminal</span></button>
        <nav aria-label="Main navigation">
          <button className={view==='world'?'active':''} onClick={()=>setView('world')}>World</button>
          <button className={view==='countries'||view==='country'?'active':''} onClick={()=>setView('countries')}>Countries</button>
          <button className={view==='company'?'active':''} onClick={()=>setView('company')}>Companies</button>
          <button className={view==='trend'?'active':''} onClick={()=>setView('trend')}>Trends</button>
          <button className={view==='compare'?'active':''} onClick={()=>setView('compare')}>Compare</button>
          <button className={view==='news'||view==='analysis'?'active':''} onClick={()=>setView('news')}>News</button>
          <button className={view==='valuation'?'active':''} onClick={()=>openValuation(null)}>Valuation</button>
          <button className={view==='dcf'?'active':''} onClick={()=>setView('dcf')}>DCF</button>
          <button className={view==='longshort'?'active':''} onClick={()=>setView('longshort')}>Long/Short</button>
        </nav>
        <div className="top-actions"><button className="command-button" onClick={()=>setCommandOpen(true)}><Search size={14}/> Search <kbd>Ctrl K</kbd></button><button className="icon-button" aria-label="Toggle theme" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={17}/>:<Moon size={17}/>}</button></div>
      </header>
      {view==='world'&&<main className="world-layout">
        <section className="globe-panel">
          <div className="eyebrow">Global terminal <span>Live view</span></div><h1>The beer sector, in one map.</h1>
          <div className="map-toolbar">
            <div className="segmented-control" role="group" aria-label="Map layer">
              <button className={mapMode==='trend'?'selected':''} onClick={()=>setMapMode('trend')}>Trend</button>
              <button className={mapMode==='brand'?'selected':''} onClick={()=>setMapMode('brand')}>Brand</button>
              <button className={mapMode==='company'?'selected':''} onClick={()=>setMapMode('company')}>Company</button>
              <button className={mapMode==='revenue'?'selected':''} onClick={()=>setMapMode('revenue')}>Revenue</button>
              <button className={mapMode==='indicator'?'selected':''} onClick={()=>setMapMode('indicator')}>Indicator</button>
            </div>
            {mapMode==='revenue'?<label className="map-select-label">Group<select aria-label="Select revenue group" value={zoneCompany} onChange={event=>setZoneCompany(event.target.value)}><option value="all">All listed brewers</option>{[...SECTOR,'ambev','bud_apac'].map(id=><option key={id} value={id}>{BREWER_NAMES[id]}</option>)}</select></label>:
              mapMode==='trend'?trendSelect:mapMode==='company'?<label className="map-select-label">Company<select aria-label="Select company" value={companyId} onChange={event=>setCompanyId(event.target.value)}>{Object.entries(BREWER_NAMES).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>:
              mapMode==='indicator'?<>
                <label className="map-select-label">Category<select aria-label="Filter indicator category" value={selectedIndicatorCategory} onChange={event=>{
                  const category=event.target.value;setSelectedIndicatorCategory(category)
                  const next=indicatorDefinitions.find(indicator=>category==='All categories'||indicator.category===category)
                  if(next)setSelectedIndicatorId(next.id)
                }}>{indicatorCategories.map(category=><option key={category}>{category}</option>)}</select></label>
                <label className="map-select-label">Indicator<select aria-label="Select indicator" value={selectedIndicatorId} onChange={event=>setSelectedIndicatorId(event.target.value)}>{indicatorOptions.map(indicator=><option key={indicator.id} value={indicator.id}>{indicator.label}</option>)}</select></label>
                <label className="map-select-label">Year<select aria-label="Select data year" value={activeYear} onChange={event=>setSelectedYear(Number(event.target.value))}>{indicatorYears.length?indicatorYears.map(year=><option key={year} value={year}>{year}</option>):<option value={activeYear}>No observations</option>}</select></label>
              </>:
              <label className="map-select-label">Brand<select aria-label="Select brand" value={selectedBrandId} onChange={event=>setSelectedBrandId(event.target.value)}>{brandNames(library,brands.map(b=>b.name)).map(name=><option key={name} value={name}>{name}</option>)}</select></label>}
          </div>
          <Globe mode={mapMode} layer={layer} selectedCountry={selectedCountry} onCountry={country=>{setSelectedCountry(country.name);setView('country')}} indicator={selectedIndicatorId} values={indicatorValues} indicatorDefinition={selectedIndicator} year={activeYear} countryIds={nameToCountryId}/>
          <div className="map-caption"><span>{mapMode==='indicator'?`${selectedIndicator?.category??'Indicator'} · ${indicatorValues.size} countries`:`${mapMode} layer`}</span><strong>{mapMode==='indicator'?selectedIndicator?.label??'Select an indicator':layer?.title}</strong><button onClick={()=>setView('country')}>Open {selectedCountry} <ChevronRight size={14}/></button></div>
          {mapMode==='trend'&&<TrendInsights library={library} id={trendId}/>}
          {mapMode==='revenue'&&<ZoneInsights zones={zones} who={zoneName}/>}
          {mapMode==='brand'&&<PresenceInsights library={library} companies={companies} brand={selectedBrandId} onValuation={openValuation}/>}
          {mapMode==='company'&&<CompanyEvolution companies={companies} id={companyId}/>}
          {mapMode==='company'&&<PresenceInsights library={library} company={companyId}/>}
          {mapMode==='indicator'&&selectedIndicatorId!=='beer_share_of_alcohol_range'&&<IndicatorInsights year={activeYear} label={selectedIndicator?.label??''} unit={selectedIndicator?.unit??''}
            items={countryRecords.filter(c=>indicatorValues.has(c.id)).map(c=>({name:c.name,value:indicatorValues.get(c.id)!}))}/>}
          {mapMode==='indicator'&&<div className="indicator-summary" role="status">
            <p>{selectedIndicator?.description}</p>
            <span>{selectedIndicatorId==='beer_share_of_alcohol_range'?`${indicatorValues.size} countries · ${activeYear} · ranges only, no average is calculated`:indicatorValues.size?`Source world estimate (${activeYear}): ${officialWorldBenchmark?.toLocaleString(undefined,{maximumSignificantDigits:4})??'Not published'} ${selectedIndicator?.unit} · country mean: ${worldAverage?.toLocaleString(undefined,{maximumSignificantDigits:4})} ${selectedIndicator?.unit}`:'No observations downloaded for this indicator yet.'}</span>
            {selectedIndicator?.sourceUrl&&<a href={selectedIndicator.sourceUrl} target="_blank" rel="noreferrer">Source: {selectedIndicator.publisher} <ArrowUpRight size={12}/></a>}
          </div>}
        </section>
        <aside className="world-aside"><div className="panel-heading"><div><span>Today on the terminal</span><h2>Five things to know</h2></div><span className="date">16 Dec 2026</span></div>
          <ol className="briefing">
            <li><span>01</span><div><strong>Every mapped country can be selected</strong><p>Beer data shows its source and year; gaps stay “Not available”.</p></div></li>
            <li><span>02</span><div><strong>Alcohol-free growth is a hypothesis to test</strong><p>Category growth does not automatically mean better brewer margins.</p></div></li>
            <li><span>03</span><div><strong>Brand coverage is partial</strong><p>A grey country does not mean a brand is not sold there.</p></div></li>
            <li><span>04</span><div><strong>Country comparison is available</strong><p>Compare the structure and clearly identify the data gaps.</p></div></li>
            <li><span>05</span><div><strong>The globe keeps turning</strong><p>Drag it to rotate, or click a country to open its profile.</p></div></li>
          </ol><button className="text-card" onClick={()=>setView('countries')}><span>Browse countries <small>{countryRecords.length} profiles</small></span><ArrowUpRight size={18}/></button>
        </aside>
      </main>}
      {view==='countries'&&<main className="report">
        <div className="breadcrumb"><button className="breadcrumb-link" onClick={()=>setView('world')}>World</button><ChevronRight size={12}/><strong>Countries</strong></div>
        <section className="report-header"><div><div className="eyebrow">Country directory · Natural Earth</div><h1>Countries &amp; territories</h1><p>Browse every mapped country plus territories covered by the sources. Missing metrics are marked Not available.</p></div><div className="country-count">{countryRecords.length} profiles</div></section>
        <label className="country-search"><Search size={16}/><input value={countryQuery} onChange={event=>setCountryQuery(event.target.value)} placeholder="Search any country or territory"/></label>
        <div className="country-directory">{filteredCountries.map(country=><button key={country.id} className="country-directory-row" onClick={()=>{setSelectedCountry(country.name);setView('country')}}><span><strong>{country.name}</strong><small>{country.priority} · {country.coverage}</small></span><StatusBadge status={country.status}/><ChevronRight size={15}/></button>)}</div>
      </main>}
      {view==='country'&&<main className="report">
        <div className="breadcrumb"><button className="breadcrumb-link" onClick={()=>setView('world')}>World</button><ChevronRight size={12}/> <strong>{selectedCountry}</strong></div>
        <section className="report-header"><div><div className="eyebrow">Country report · {countryProfile?.priority??'Map profile'}</div><h1>{selectedCountry}</h1><p>{countryProfile?.coverage??'Geographic profile'} · Source date: {countryProfile?.dataAsOf??'Not available'}</p></div><div className="header-actions"><button onClick={()=>setView('world')}>Back to globe <ChevronRight size={14}/></button></div></section>
        <section className="country-map-card"><Globe mode={mapMode} layer={layer} selectedCountry={selectedCountry} onCountry={country=>setSelectedCountry(country.name)} zoomed indicator={selectedIndicatorId} values={indicatorValues} indicatorDefinition={selectedIndicator} year={activeYear} countryIds={nameToCountryId}/><div><span className="card-label">Map detail</span><strong>{selectedCountry}</strong><p>{countryProfile&&countryProfile.coverage.includes('not drawn')?'This territory is too small to appear on the map.':'Drag to move, use + and − to zoom, or click a neighbouring country.'}</p><StatusBadge status={countryProfile?.status??'N/A'}/></div></section>
        <div className="metrics-grid">{([['Beer production','beer_production_hl_barthhaas','hl'],['Consumption per capita','beer_volume_per_capita_liters','L'],['Consumption volume','beer_volume_hl','hl'],['Beer drinking per adult (pure alcohol)','beer_alcohol_per_adult_liters','L']] as const).map(([title,id,unit])=>{
          const entry=Object.values(library.countries).find(c=>c.name===selectedCountry)
          const reported=latest(entry,id)
          const estimate=!reported&&id==='beer_volume_per_capita_liters'?latest(entry,'beer_litres_per_adult_est'):undefined
          const point=reported??estimate
          return <Metric key={id} label={estimate?`Beer per adult · estimate · ${estimate.y}`:point?`${title} · ${point.y}`:title} value={point?`${estimate?'≈ ':''}${formatPoint(point)} ${unit}`:'Not available'} status={estimate?'Estimate':point?'Third-party':'N/A'}/>
        })}</div>
        <section className="country-indicator-section">
          <div className="card-heading"><div><div className="card-label">Selected global indicator · {selectedIndicator?.category??'Data'}</div><h2>{selectedIndicator?.label??'Historical indicator'}</h2></div><StatusBadge status={selectedIndicatorSeries?'Third-party':'N/A'}/></div>
          <div className="country-indicator-summary">
            <strong>{selectedIndicatorId&&selectedCountryId&&indicatorValues.has(selectedCountryId)?show(indicatorValues.get(selectedCountryId)!,selectedIndicatorId,5):'Not available'}</strong>
            <span>{selectedIndicator?.unit??''} · {activeYear}</span>
            <span>World source estimate: {officialWorldBenchmark?.toLocaleString(undefined,{maximumSignificantDigits:5})??'Not available'} {selectedIndicator?.unit??''}</span>
            <span>Country mean: {worldAverage?.toLocaleString(undefined,{maximumSignificantDigits:5})??'Not available'} {selectedIndicator?.unit??''}</span>
          </div>
          {selectedIndicatorId==='beer_share_of_alcohol_range'?null:countryIndicatorHistory.length?<div className="country-indicator-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={countryIndicatorHistory} margin={{top:8,right:18,bottom:0,left:8}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="year" stroke="var(--muted)" tickLine={false}/><YAxis stroke="var(--muted)" tickLine={false} width={64} tickFormatter={v=>Intl.NumberFormat('en',{notation:'compact'}).format(v)}/><Tooltip contentStyle={{background:'var(--panel)',border:'1px solid var(--border)',borderRadius:8}}/><Line type="monotone" dataKey="country" name={selectedCountry} stroke="#dfa654" strokeWidth={2.5} connectNulls={false} dot={false}/><Line type="monotone" dataKey="world" name="Country mean" stroke="#76a899" strokeWidth={1.5} connectNulls dot={false}/></LineChart></ResponsiveContainer></div>:<div className="indicator-empty">Historical values for this country are not available in the downloaded source series.</div>}
          <p className="indicator-provenance">{selectedIndicator?.description} {selectedIndicator?.sourceUrl&&<>Source: <a href={selectedIndicator.sourceUrl} target="_blank" rel="noreferrer">{selectedIndicator.publisher}{selectedIndicator.worldBankCode&&` · indicator ${selectedIndicator.worldBankCode}`}<ArrowUpRight size={12}/></a></>} Collection date: {selectedIndicatorSeries?.retrievedAt??'Not downloaded'}</p>
        </section>
        <CountryLayers library={library} name={selectedCountry}/>
        <CountryData key={selectedCountry} library={library} name={selectedCountry} breweryFile={breweries}/>
      </main>}
      {view==='company'&&<main className="report">
        <div className="breadcrumb">Companies</div>
        <BrewerData companies={companies} library={library} extra={id=><ValuationCard id={id} onOpen={openValuation}/>}/>
        <section className="report-header company-header"><div><div className="eyebrow">Company report · ABI</div><h1>Anheuser-Busch InBev</h1><p>{slice.company.ticker} · {slice.company.listing} · {slice.company.currency}</p></div><div className="header-actions"><button onClick={()=>setView('trend')}>Trend exposure <ChevronRight size={14}/></button></div></section>
        <div className="metrics-grid"><Metric label="Revenue" value={`${slice.company.revenueUsdBn?.toFixed(3)}bn`} status={slice.company.revenueStatus} source={slice.company.revenueSource}/><Metric label="Organic revenue growth" value={`${slice.company.organicRevenueGrowthPct}%`} status={slice.company.growthStatus} source={slice.company.growthSource}/><Metric label="Normalized EBITDA" value="Not available" status="N/A"/><Metric label="Data as of" value="FY2024" status="Reported" source={slice.company.revenueSource}/></div>
        <section className="company-grid"><article className="content-card chart-card"><div className="card-heading"><div><div className="card-label">Published revenue</div><h2>USD billions</h2></div><StatusBadge status="Reported"/></div><div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={slice.company.financials} margin={{top:8,right:12,bottom:0,left:-18}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="year" stroke="var(--muted)" tickLine={false}/><YAxis stroke="var(--muted)" tickLine={false} domain={[40,65]}/><Tooltip contentStyle={{background:'var(--panel)',border:'1px solid var(--border)',borderRadius:8}}/><Line type="monotone" dataKey="revenue" stroke="#dfa654" strokeWidth={2.5} dot={{r:3,fill:'#dfa654'}}/></LineChart></ResponsiveContainer></div><p className="so-what"><strong>So what?</strong> Revenue recovered after 2020, but 2024 alone cannot separate organic mix, FX and perimeter effects.</p></article><article className="content-card thesis-card"><div className="card-label">In one minute</div><p>{slice.company.summary}</p><div className="cases"><div><span>Bull case</span><p>{slice.company.bullCase}</p></div><div><span>Bear case</span><p>{slice.company.bearCase}</p></div></div><div className="question"><span>Central question</span><strong>{slice.company.centralQuestion}</strong></div></article></section>
        <SourceSection sources={sources}/>
      </main>}
      {view==='trend'&&<main className="trend-layout"><section className="trend-main"><div className="breadcrumb">Trends <ChevronRight size={12}/> <strong>{trend.name}</strong></div><div className="eyebrow">Trend map</div><h1>{trend.name}</h1><p className="trend-definition">{trend.definition}</p><div className="map-toolbar">{trendSelect}</div><Globe mode="trend" layer={trendLayer(library,trendId)} selectedCountry={selectedCountry} onCountry={country=>{setSelectedCountry(country.name);setView('country')}} indicator={selectedIndicatorId} values={indicatorValues} indicatorDefinition={selectedIndicator} year={activeYear} countryIds={nameToCountryId}/></section><aside className="trend-aside"><div className="panel-heading"><div><span>Click a country on the map</span><h2>Country detail</h2></div></div><CountryLayers library={library} name={selectedCountry} onOpen={()=>setView('country')}/>{trendId==='alcohol-free'&&<>{slice.trend.evidenceFor.map(item=><div className="evidence" key={item}><span className="evidence-positive">For</span><p>{item}</p></div>)}{slice.trend.evidenceAgainst.map(item=><div className="evidence" key={item}><span className="evidence-negative">Against</span><p>{item}</p></div>)}</>}</aside></main>}
      {view==='compare'&&<main className="report">
        <div className="breadcrumb"><button className="breadcrumb-link" onClick={()=>setView('world')}>World</button><ChevronRight size={12}/><strong>Compare countries</strong></div>
        <section className="report-header"><div><div className="eyebrow">Country comparison · up to four</div><h1>Compare markets</h1><p>Compare available, sourced indicators side by side. Missing data stays explicit.</p></div></section>
        <div className="compare-selectors">{compareCountries.map((country,index)=><label key={index}>Country {index+1}<select value={country} onChange={event=>setCompareCountries(previous=>previous.map((item,itemIndex)=>itemIndex===index?event.target.value:item))}>{countryRecords.map(record=><option key={record.id} value={record.name}>{record.name}</option>)}</select></label>)}</div>
        <div className="country-compare">{compareCountries.map(name=>{const record=countryRecords.find(country=>country.name===name);const countryValue=record?indicatorValues.get(record.id):undefined;return <article className="content-card" key={name}><div className="card-label">{name}</div><StatusBadge status={record?.status??'N/A'}/><dl><dt>{selectedIndicator?.label??'Selected indicator'} · {activeYear}</dt><dd>{countryValue===undefined?'Not available':`${show(countryValue,selectedIndicatorId,5)} ${selectedIndicator?.unit??''}`}</dd><dt>Volume</dt><dd>{record?.market.volumeHl??'Not available'}</dd><dt>Market value</dt><dd>{record?.market.valueEur??'Not available'}</dd><dt>Per-capita consumption</dt><dd>{record?.market.perCapitaLiters??'Not available'}</dd><dt>10-year growth</dt><dd>{record?.market.cagr10yPct??'Not available'}</dd><dt>Leader</dt><dd>{record?.market.leader??'Not available'}</dd><dt>Alcohol-free share</dt><dd>{record?.market.alcoholFreeSharePct??'Not available'}</dd></dl></article>})}</div>
        <CompareTable library={library} names={compareCountries}/>
        <p className="compare-caveat">Selected indicator: {selectedIndicator?.label??'Not selected'} ({activeYear}) · source world estimate: {officialWorldBenchmark?.toLocaleString(undefined,{maximumSignificantDigits:5})??'Not available'} {selectedIndicator?.unit??''} · unweighted country mean: {worldAverage?.toLocaleString(undefined,{maximumSignificantDigits:5})??'Not available'}. Missing values are excluded; no estimates are substituted.</p>
        <p className="compare-caveat">Comparisons are descriptive only. No country ranking is calculated from missing data.</p>
      </main>}
      {view==='news'&&<NewsPage library={library} onAnalyse={item=>{setNewsItem(item);setView('analysis')}}/>}
      {view==='analysis'&&newsItem&&<NewsAnalysisPage key={newsItem.url} item={newsItem} onBack={()=>setView('news')} onValuation={openValuation}/>}
      {view==='valuation'&&<ValuationPage company={valuationId} onOpen={openValuation}/>}
      {view==='dcf'&&<DcfPage onOpen={openValuation}/>}
      {view==='longshort'&&<LongShortPage/>}
      {commandOpen&&<div className="command-overlay" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={event=>event.target===event.currentTarget&&setCommandOpen(false)}><div className="command-dialog"><div className="command-input"><Command size={17}/><input autoFocus value={command} onChange={event=>setCommand(event.target.value)} placeholder="Try Belgium, ABI or T02"/><button onClick={()=>setCommandOpen(false)}>Esc</button></div><div className="command-results">{searchResults.map(item=><button key={item.label} onClick={()=>{item.action();setCommandOpen(false);setCommand('')}}><div><strong>{item.label}</strong><small>{item.detail}</small></div><ChevronRight size={15}/></button>)}</div></div></div>}
    </div>
  )
}

function SourceSection({sources}:{sources:Source[]}) {
  return <section className="sources"><div className="card-label">Sources</div>{sources.map(source=><article id={`source-${source.id}`} key={source.id}><div><strong>{source.publisher}</strong><span>{source.title}</span></div><a href={source.url} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={13}/></a><small>{source.verification}</small></article>)}</section>
}

export default App
