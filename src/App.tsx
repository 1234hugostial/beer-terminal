import { useEffect, useMemo, useRef, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Command, Moon, Sun, Search, Globe2, ArrowUpRight, ChevronRight } from 'lucide-react'
import './App.css'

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
type CountryShape = { id:string; name:string; paths:string[]; x:number; y:number }
type Brand = { id:string; name:string; segment:string; status:string; sourceId:string }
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

const mapWidth=900
const mapHeight=450
const dataPath=(file:string)=>`${import.meta.env.BASE_URL}data/${file}`
let decodedCountries:CountryShape[]|null=null
const makeMapTransform=(rotation:number,centerX:number,centerY:number,scale:number,fixed:boolean)=>
  `translate(${mapWidth/2-centerX*scale},${mapHeight/2-centerY*scale}) scale(${scale}) translate(${fixed?0:-rotation},0)`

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
  const projectRing=(coordinates:number[][])=>{
    if(coordinates.length<3)return ''
    const points=coordinates.map(([longitude,latitude])=>[
      (longitude+180)/360*mapWidth,
      (90-latitude)/180*mapHeight
    ])
    let path=`M${points[0][0].toFixed(2)},${points[0][1].toFixed(2)}`
    for(let i=1;i<points.length;i++){
      const previous=points[i-1]
      const point=points[i]
      if(Math.abs(point[0]-previous[0])>mapWidth/2)path+=` M${point[0].toFixed(2)},${point[1].toFixed(2)}`
      else path+=` L${point[0].toFixed(2)},${point[1].toFixed(2)}`
    }
    return `${path} Z`
  }
  const geometryPolygons=(geometry:Topology['objects']['countries']['geometries'][number]):number[][][]=>{
    if(geometry.type==='Polygon')return (geometry.arcs as number[][]).map(ringCoordinates)
    if(geometry.type==='MultiPolygon')return (geometry.arcs as number[][][]).flatMap(polygon=>polygon.map(ringCoordinates))
    return []
  }
  return topology.objects.countries.geometries.map(geometry=>{
    const polygons=geometryPolygons(geometry)
    const coordinates=polygons.flat()
    const center=coordinates.reduce((sum,point)=>[sum[0]+point[0],sum[1]+point[1]],[0,0])
    const x=coordinates.length?(center[0]/coordinates.length+180)/360*mapWidth:mapWidth/2
    const y=coordinates.length?(90-center[1]/coordinates.length)/180*mapHeight:mapHeight/2
    const name=geometry.properties.name
    const id=String(geometry.id??`name-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`)
    return {id,name,paths:polygons.map(projectRing).filter(Boolean),x,y}
  }).filter(country=>country.name&&country.paths.length).sort((a,b)=>a.name.localeCompare(b.name))
}

function Globe({mode,onCountry,selectedCountry,selectedBrand,zoomed=false}:{mode:'trend'|'brand';onCountry:(country:{id:string;name:string})=>void;selectedCountry:string;selectedBrand:Brand|null;zoomed?:boolean}) {
  const [countries,setCountries]=useState<CountryShape[]>(decodedCountries??[])
  const [loadError,setLoadError]=useState(false)
  const [zoom,setZoom]=useState(zoomed?2.45:1)
  const [hovered,setHovered]=useState<CountryShape|null>(null)
  const rotationRef=useRef(0)
  const dragging=useRef(false)
  const lastX=useRef(0)
  const mapGroupRef=useRef<SVGGElement|null>(null)
  const selected=countries.find(country=>country.id===selectedCountry||country.name===selectedCountry)
  const scale=zoom
  const centerX=zoomed&&selected?selected.x:mapWidth/2
  const centerY=zoomed&&selected?selected.y:mapHeight/2
  useEffect(()=>{
    if(decodedCountries)return
    fetch(dataPath('countries-110m.json'))
      .then(response=>{if(!response.ok)throw new Error(`Map data request failed: ${response.status}`);return response.json() as Promise<Topology>})
      .then(topology=>{decodedCountries=decodeTopology(topology);setCountries(decodedCountries)})
      .catch(()=>setLoadError(true))
  },[])
  useEffect(()=>{
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    let frame=0
    let last=0
    const updateTransform=()=>{
      mapGroupRef.current?.setAttribute('transform',makeMapTransform(rotationRef.current,centerX,centerY,scale,zoomed))
    }
    const animate=(time:number)=>{
      if(!dragging.current&&time-last>30){
        rotationRef.current=(rotationRef.current+.35)%mapWidth
        updateTransform()
        last=time
      }
      frame=requestAnimationFrame(animate)
    }
    frame=requestAnimationFrame(animate)
    return()=>cancelAnimationFrame(frame)
  },[centerX,centerY,scale,zoomed])
  const handleWheel=(event:React.WheelEvent<SVGSVGElement>)=>{
    event.preventDefault()
    setZoom(value=>Math.max(1,Math.min(4,value+(event.deltaY<0?.2:-.2))))
  }
  const choose=(country:CountryShape)=>{
    onCountry({id:country.id,name:country.name})
  }
  return <div className={`globe ${zoomed?'globe-zoomed':''}`}>
    <svg viewBox={`0 0 ${mapWidth} ${mapHeight}`} aria-label="Rotating world map with clickable country borders" onWheel={handleWheel}
      onPointerDown={event=>{dragging.current=true;lastX.current=event.clientX;event.currentTarget.setPointerCapture(event.pointerId)}}
      onPointerMove={event=>{if(dragging.current){rotationRef.current=(rotationRef.current-(event.clientX-lastX.current)*.7+mapWidth)%mapWidth;lastX.current=event.clientX;mapGroupRef.current?.setAttribute('transform',makeMapTransform(rotationRef.current,centerX,centerY,scale,zoomed))}}}
      onPointerUp={()=>{dragging.current=false}}>
      <defs><clipPath id="world-globe-clip"><ellipse cx={mapWidth/2} cy={mapHeight/2} rx={mapWidth*.48} ry={mapHeight*.46}/></clipPath><radialGradient id="ocean"><stop offset="0%" stopColor="#1b2a32"/><stop offset="100%" stopColor="#091116"/></radialGradient></defs>
      <ellipse cx={mapWidth/2} cy={mapHeight/2} rx={mapWidth*.48} ry={mapHeight*.46} fill="url(#ocean)" stroke="#31444b"/>
      <g clipPath="url(#world-globe-clip)">
        <g ref={mapGroupRef} transform={makeMapTransform(0,centerX,centerY,scale,zoomed)}>
          {[0,1,2].map(copy=><g key={copy} transform={`translate(${copy*mapWidth},0)`}>
            {countries.map(country=>{
            const isSelected=country.id===selectedCountry||country.name===selectedCountry
            const hasMetric=mode==='trend'&&country.name==='Belgium'
            return <path key={country.id} d={country.paths.join(' ')} className={`country-shape ${isSelected?'country-selected':''} ${hasMetric?'country-data':''}`}
              onPointerEnter={()=>setHovered(country)} onPointerLeave={()=>setHovered(null)}
              onClick={()=>choose(country)} aria-label={country.name} role="button" tabIndex={0}
              onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose(country)}}}/>
            })}
          </g>)}
        </g>
      </g>
      {[-90,-45,0,45,90].map(latitude=><ellipse key={latitude} cx={mapWidth/2} cy={mapHeight/2} rx={mapWidth*.48} ry={Math.cos(latitude*Math.PI/180)*mapHeight*.46} fill="none" stroke="#51666c" strokeOpacity=".17" pointerEvents="none"/>)}
    </svg>
    <div className="globe-controls"><button aria-label="Zoom out" onClick={()=>setZoom(value=>Math.max(1,value-.25))}>−</button><button aria-label="Zoom in" onClick={()=>setZoom(value=>Math.min(4,value+.25))}>+</button></div>
    <div className="globe-tag"><span className="tag-dot"/>{loadError?'Map data could not load':countries.length?`${countries.length} countries & territories · drag to rotate · scroll to zoom`:'Loading country boundaries…'}</div>
    {hovered&&<div className="country-tooltip"><strong>{hovered.name}</strong><span>{mode==='brand'?`${selectedBrand?.name??'Selected brand'} · market footprint not available`:hovered.name==='Belgium'?'T02 intensity: 3.5 / 5 · Estimate':'T02 intensity: Not available'}</span><small>Click for country detail</small></div>}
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
  const [view,setView]=useState<'world'|'countries'|'country'|'company'|'trend'|'compare'>('world')
  const [mapMode,setMapMode]=useState<'trend'|'brand'>('trend')
  const [selectedBrandId,setSelectedBrandId]=useState('budweiser')
  const [selectedCountry,setSelectedCountry]=useState('Belgium')
  const [countryQuery,setCountryQuery]=useState('')
  const [compareCountries,setCompareCountries]=useState(['Belgium','France','Germany','United States of America'])
  const [theme,setTheme]=useState<'dark'|'light'>('dark')
  const [commandOpen,setCommandOpen]=useState(false)
  const [command,setCommand]=useState('')
  const selectedBrand=brands.find(brand=>brand.id===selectedBrandId)??null
  useEffect(()=>{
    Promise.all([
      fetch(dataPath('vertical-slice.json')).then(r=>r.json()),
      fetch(dataPath('sources.json')).then(r=>r.json()),
      fetch(dataPath('brands.json')).then(r=>r.json()),
      fetch(dataPath('countries.json')).then(r=>r.json())
    ]).then(([data,sourceData,brandData,countryData])=>{setSlice(data);setSources(sourceData);setBrands(brandData);setCountryRecords(countryData.records)})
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
      {label:'T02 Alcohol-free',detail:'Trend exposure',action:()=>setView('trend')},
      {label:'Compare countries',detail:'Country comparison',action:()=>setView('compare')}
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
  if(!slice)return <main className="loading"><div className="loading-mark">BT</div><p>Loading terminal data…</p></main>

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
            </div>
            {mapMode==='trend'?<label className="map-select-label">Trend<select aria-label="Select trend" defaultValue="T02"><option value="T02">T02 · Alcohol-free beer</option></select></label>:
              <label className="map-select-label">AB InBev brand<select aria-label="Select brand" value={selectedBrandId} onChange={event=>setSelectedBrandId(event.target.value)}>{brands.map(brand=><option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>}
            {mapMode==='brand'&&<span className="map-data-note">26-label working list · portfolio and markets need verification</span>}
          </div>
          <Globe mode={mapMode} selectedBrand={selectedBrand} selectedCountry={selectedCountry} onCountry={country=>{setSelectedCountry(country.name);setView('country')}}/>
          <div className="map-caption"><span>{mapMode==='trend'?'Trend layer · T02':'Brand layer'}</span><strong>{mapMode==='trend'?'Alcohol-free beer':selectedBrand?.name??'Select a brand'}</strong><button onClick={()=>setView('country')}>Open {selectedCountry} <ChevronRight size={14}/></button></div>
        </section>
        <aside className="world-aside"><div className="panel-heading"><div><span>Today on the terminal</span><h2>Five things to know</h2></div><span className="date">16 Dec 2026</span></div>
          <ol className="briefing">
            <li><span>01</span><div><strong>Every mapped country can be selected</strong><p>Market facts remain “Not available” until a source is verified.</p></div></li>
            <li><span>02</span><div><strong>Alcohol-free growth is a hypothesis to test</strong><p>Category growth does not automatically mean better brewer margins.</p></div></li>
            <li><span>03</span><div><strong>Brand locations are not yet mapped</strong><p>Choose a brand, but do not assume distribution from the map.</p></div></li>
            <li><span>04</span><div><strong>Country comparison is available</strong><p>Compare the structure and clearly identify the data gaps.</p></div></li>
            <li><span>05</span><div><strong>The globe keeps turning</strong><p>Drag it to rotate, or click a country to open its profile.</p></div></li>
          </ol><button className="text-card" onClick={()=>setView('countries')}><span>Browse countries <small>177 map profiles</small></span><ArrowUpRight size={18}/></button>
        </aside>
      </main>}
      {view==='countries'&&<main className="report">
        <div className="breadcrumb"><button className="breadcrumb-link" onClick={()=>setView('world')}>World</button><ChevronRight size={12}/><strong>Countries</strong></div>
        <section className="report-header"><div><div className="eyebrow">Country directory · Natural Earth</div><h1>Countries &amp; territories</h1><p>Browse the complete mapped geography. Missing beer-sector metrics are marked Not available.</p></div><div className="country-count">{countryRecords.length} profiles</div></section>
        <label className="country-search"><Search size={16}/><input value={countryQuery} onChange={event=>setCountryQuery(event.target.value)} placeholder="Search any country or territory"/></label>
        <div className="country-directory">{filteredCountries.map(country=><button key={country.id} className="country-directory-row" onClick={()=>{setSelectedCountry(country.name);setView('country')}}><span><strong>{country.name}</strong><small>{country.priority} · {country.coverage}</small></span><StatusBadge status={country.status}/><ChevronRight size={15}/></button>)}</div>
      </main>}
      {view==='country'&&<main className="report">
        <div className="breadcrumb"><button className="breadcrumb-link" onClick={()=>setView('world')}>World</button><ChevronRight size={12}/> <strong>{selectedCountry}</strong></div>
        <section className="report-header"><div><div className="eyebrow">Country report · {countryProfile?.priority??'Map profile'}</div><h1>{selectedCountry}</h1><p>{countryProfile?.coverage??'Geographic profile'} · Source date: {countryProfile?.dataAsOf??'Not available'}</p></div><div className="header-actions"><button onClick={()=>setView('world')}>Back to globe <ChevronRight size={14}/></button></div></section>
        <section className="country-map-card"><Globe mode={mapMode} selectedBrand={selectedBrand} selectedCountry={selectedCountry} onCountry={country=>setSelectedCountry(country.name)} zoomed/><div><span className="card-label">Map detail</span><strong>{selectedCountry}</strong><p>Country boundary from Natural Earth. Subnational market data and brewery locations are shown only when verified.</p><StatusBadge status={countryProfile?.status??'N/A'}/></div></section>
        <div className="metrics-grid"><Metric label="Beer volume" value={countryProfile?.market.volumeHl===null||countryProfile?.market.volumeHl===undefined?'Not available':`${countryProfile.market.volumeHl.toLocaleString()} hl`} status={countryProfile?.market.volumeHl===null||countryProfile?.market.volumeHl===undefined?'N/A':countryProfile.status}/><Metric label="Market leader" value={countryProfile?.market.leader??'Not available'} status={countryProfile?.market.leader?'Third-party':'N/A'}/><Metric label="Consumption per capita" value={countryProfile?.market.perCapitaLiters===null||countryProfile?.market.perCapitaLiters===undefined?'Not available':`${countryProfile.market.perCapitaLiters} L`} status={countryProfile?.market.perCapitaLiters===null||countryProfile?.market.perCapitaLiters===undefined?'N/A':countryProfile.status}/><Metric label="Data date" value={countryProfile?.dataAsOf??'Not available'} status={countryProfile?.dataAsOf?'Reported':'N/A'}/></div>
        <section className="country-analysis-grid">
          <article className="content-card"><div className="card-label">What you need to know</div><ol className="numbered"><li>Market size and growth are not available in the current verified dataset.</li><li>Country-specific brand presence is not inferred from global ownership.</li><li>Consumer, channel and demographic indicators require dated, country-level sources.</li><li>Alcohol-free category definitions and reporting vary across jurisdictions.</li><li>Regulatory rates and restrictions need direct confirmation from official sources.</li></ol><div className="bottom-line"><span>Bottom line</span><strong>This is a geographic profile, not yet a complete country-market analysis.</strong></div></article>
          <article className="content-card"><div className="card-label">Market structure</div><div className="missing"><Globe2 size={22}/><strong>Market shares: Not available</strong><p>Volume, value, concentration and channel splits are not published here until individually sourced.</p></div></article>
          <CountryDataCard title="Consumers & demographics" lines={['Legal-age population and consumption','Income, affordability and elasticities','On-trade and off-trade channel mix']}/>
          <CountryDataCard title="Trends & regulation" lines={['Alcohol-free / low-alcohol trend intensity','Excise, VAT and minimum-price rules','Advertising, age, sales and labelling rules']}/>
          <CountryDataCard title="Players & brands" lines={['Active brewers and verified market presence','Brand owner, licence and distribution links','Operating brewery sites with location precision']}/>
          <CountryDataCard title="News & opportunities" lines={['Analyst-reviewed sector news','Evidence for and against market catalysts','Country-specific investment risks']}/>
        </section>
        <section className="map-strip"><div><span>Data gaps</span><strong>{countryProfile?.dataGaps.length??7} research areas</strong><p>Unverified facts stay unavailable; map data describes borders only.</p></div><button onClick={()=>setView('compare')}>Compare countries <ChevronRight size={14}/></button></section>
        <SourceSection sources={sources}/>
      </main>}
      {view==='company'&&<main className="report">
        <div className="breadcrumb">Companies <ChevronRight size={12}/> <strong>AB InBev</strong></div>
        <section className="report-header company-header"><div><div className="eyebrow">Company report · ABI</div><h1>Anheuser-Busch InBev</h1><p>{slice.company.ticker} · {slice.company.listing} · {slice.company.currency}</p></div><div className="header-actions"><button onClick={()=>setView('trend')}>Trend exposure <ChevronRight size={14}/></button></div></section>
        <div className="metrics-grid"><Metric label="Revenue" value={`${slice.company.revenueUsdBn?.toFixed(3)}bn`} status={slice.company.revenueStatus} source={slice.company.revenueSource}/><Metric label="Organic revenue growth" value={`${slice.company.organicRevenueGrowthPct}%`} status={slice.company.growthStatus} source={slice.company.growthSource}/><Metric label="Normalized EBITDA" value="Not available" status="N/A"/><Metric label="Data as of" value="FY2024" status="Reported" source={slice.company.revenueSource}/></div>
        <section className="company-grid"><article className="content-card chart-card"><div className="card-heading"><div><div className="card-label">Published revenue</div><h2>USD billions</h2></div><StatusBadge status="Reported"/></div><div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={slice.company.financials} margin={{top:8,right:12,bottom:0,left:-18}}><CartesianGrid stroke="var(--line)" vertical={false}/><XAxis dataKey="year" stroke="var(--muted)" tickLine={false}/><YAxis stroke="var(--muted)" tickLine={false} domain={[40,65]}/><Tooltip contentStyle={{background:'var(--panel)',border:'1px solid var(--border)',borderRadius:8}}/><Line type="monotone" dataKey="revenue" stroke="#dfa654" strokeWidth={2.5} dot={{r:3,fill:'#dfa654'}}/></LineChart></ResponsiveContainer></div><p className="so-what"><strong>So what?</strong> Revenue recovered after 2020, but 2024 alone cannot separate organic mix, FX and perimeter effects.</p></article><article className="content-card thesis-card"><div className="card-label">In one minute</div><p>{slice.company.summary}</p><div className="cases"><div><span>Bull case</span><p>{slice.company.bullCase}</p></div><div><span>Bear case</span><p>{slice.company.bearCase}</p></div></div><div className="question"><span>Central question</span><strong>{slice.company.centralQuestion}</strong></div></article></section>
        <SourceSection sources={sources}/>
      </main>}
      {view==='trend'&&<main className="trend-layout"><section className="trend-main"><div className="breadcrumb">Trends <ChevronRight size={12}/> <strong>T02</strong></div><div className="eyebrow">Heat map · 2024–2031</div><h1>{slice.trend.name}</h1><p className="trend-definition">{slice.trend.definition}</p><Globe mode="trend" selectedBrand={selectedBrand} selectedCountry={selectedCountry} onCountry={country=>{setSelectedCountry(country.name);setView('country')}}/><div className="timeline"><span>2024</span><input type="range" min="2024" max="2031" defaultValue="2024" aria-label="Trend year"/><span>2031E</span></div></section><aside className="trend-aside"><div className="panel-heading"><div><span>Exposure</span><h2>Winning and losing questions</h2></div><StatusBadge status="Estimate"/></div>{slice.trend.evidenceFor.map(item=><div className="evidence" key={item}><span className="evidence-positive">For</span><p>{item}</p></div>)}{slice.trend.evidenceAgainst.map(item=><div className="evidence" key={item}><span className="evidence-negative">Against</span><p>{item}</p></div>)}<div className="exposure-row"><span>AB InBev</span><strong>+1.2</strong><StatusBadge status="Estimate"/></div><button className="text-card" onClick={()=>setView('company')}><span>Open ABI report <small>Trend exposure</small></span><ArrowUpRight size={18}/></button></aside></main>}
      {view==='compare'&&<main className="report">
        <div className="breadcrumb"><button className="breadcrumb-link" onClick={()=>setView('world')}>World</button><ChevronRight size={12}/><strong>Compare countries</strong></div>
        <section className="report-header"><div><div className="eyebrow">Country comparison · up to four</div><h1>Compare markets</h1><p>Compare available, sourced indicators side by side. Missing data stays explicit.</p></div></section>
        <div className="compare-selectors">{compareCountries.map((country,index)=><label key={index}>Country {index+1}<select value={country} onChange={event=>setCompareCountries(previous=>previous.map((item,itemIndex)=>itemIndex===index?event.target.value:item))}>{countryRecords.map(record=><option key={record.id} value={record.name}>{record.name}</option>)}</select></label>)}</div>
        <div className="country-compare">{compareCountries.map(name=>{const record=countryRecords.find(country=>country.name===name);return <article className="content-card" key={name}><div className="card-label">{name}</div><StatusBadge status={record?.status??'N/A'}/><dl><dt>Volume</dt><dd>{record?.market.volumeHl??'Not available'}</dd><dt>Market value</dt><dd>{record?.market.valueEur??'Not available'}</dd><dt>Per-capita consumption</dt><dd>{record?.market.perCapitaLiters??'Not available'}</dd><dt>10-year growth</dt><dd>{record?.market.cagr10yPct??'Not available'}</dd><dt>Leader</dt><dd>{record?.market.leader??'Not available'}</dd><dt>Alcohol-free share</dt><dd>{record?.market.alcoholFreeSharePct??'Not available'}</dd></dl></article>})}</div>
        <p className="compare-caveat">Comparisons are descriptive only. No country ranking is calculated from missing data.</p>
      </main>}
      {commandOpen&&<div className="command-overlay" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={event=>event.target===event.currentTarget&&setCommandOpen(false)}><div className="command-dialog"><div className="command-input"><Command size={17}/><input autoFocus value={command} onChange={event=>setCommand(event.target.value)} placeholder="Try Belgium, ABI or T02"/><button onClick={()=>setCommandOpen(false)}>Esc</button></div><div className="command-results">{searchResults.map(item=><button key={item.label} onClick={()=>{item.action();setCommandOpen(false);setCommand('')}}><div><strong>{item.label}</strong><small>{item.detail}</small></div><ChevronRight size={15}/></button>)}</div></div></div>}
    </div>
  )
}

function SourceSection({sources}:{sources:Source[]}) {
  return <section className="sources"><div className="card-label">Sources</div>{sources.map(source=><article id={`source-${source.id}`} key={source.id}><div><strong>{source.publisher}</strong><span>{source.title}</span></div><a href={source.url} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={13}/></a><small>{source.verification}</small></article>)}</section>
}

function CountryDataCard({title,lines}:{title:string;lines:string[]}) {
  return <article className="content-card country-data-card"><div className="card-label">{title}</div>{lines.map(line=><div className="data-gap-row" key={line}><span>{line}</span><StatusBadge status="N/A"/></div>)}</article>
}
export default App
