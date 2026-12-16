import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const indicatorsPath = path.join(projectRoot, 'public/data/indicators.json')
const countriesPath = path.join(projectRoot, 'public/data/countries.json')
const outputPath = path.join(projectRoot, 'public/data/global-indicators.json')
const worldBankApi = 'https://api.worldbank.org/v2/country/all/indicator'

const aliases = new Map([
  ['Bahamas, The', 'Bahamas'],
  ['Bolivia', 'Bolivia'],
  ['Brunei Darussalam', 'Brunei'],
  ['Congo, Dem. Rep.', 'Dem. Rep. Congo'],
  ['Congo, Rep.', 'Congo'],
  ['Czech Republic', 'Czechia'],
  ['Egypt, Arab Rep.', 'Egypt'],
  ['Gambia, The', 'Gambia'],
  ['Hong Kong SAR, China', 'Hong Kong'],
  ['Iran, Islamic Rep.', 'Iran'],
  ['Korea, Dem. People’s Rep.', 'North Korea'],
  ["Korea, Dem. People's Rep.", 'North Korea'],
  ['Korea, Rep.', 'South Korea'],
  ['Kyrgyz Republic', 'Kyrgyzstan'],
  ['Lao PDR', 'Laos'],
  ['Macedonia, FYR', 'Macedonia'],
  ['Micronesia, Fed. Sts.', 'Micronesia'],
  ['Russian Federation', 'Russia'],
  ['Slovak Republic', 'Slovakia'],
  ['Syrian Arab Republic', 'Syria'],
  ['Turkiye', 'Turkey'],
  ['United States', 'United States of America'],
  ['Venezuela, RB', 'Venezuela'],
  ['Yemen, Rep.', 'Yemen']
])

function normalizeName(name) {
  return name.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function matchCountryId(name, countryIds) {
  const mappedName = aliases.get(name) ?? name
  return countryIds.get(normalizeName(mappedName)) ?? null
}

async function fetchIndicatorRows(code, fetchImpl) {
  const rows = []
  let page = 1
  let pageCount = 1

  do {
    const url = new URL(`${worldBankApi}/${encodeURIComponent(code)}`)
    url.search = new URLSearchParams({
      format: 'json',
      per_page: '20000',
      page: String(page),
      date: `1960:${new Date().getUTCFullYear()}`
    }).toString()
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(30000) })
    if (!response.ok) throw new Error(`World Bank request for ${code} failed: HTTP ${response.status}`)
    const payload = await response.json()
    if (!Array.isArray(payload) || !payload[0] || !Array.isArray(payload[1])) {
      throw new Error(`World Bank returned an invalid response for indicator ${code}`)
    }

    pageCount = Number(payload[0].pages)
    if (!Number.isInteger(pageCount) || pageCount < 1) {
      throw new Error(`World Bank returned invalid pagination metadata for indicator ${code}`)
    }

    rows.push(...payload[1])
    page += 1
  } while (page <= pageCount)

  return rows
}

export async function buildIndicatorDataset({ fetchImpl = fetch, countries, indicators, retrievedAt = new Date().toISOString() }) {
  const countryIds = new Map(countries.map(country => [normalizeName(country.name), country.id]))
  const result = {}

  for (const indicator of indicators.filter(item => item.worldBankCode)) {
    const sourceRows = await fetchIndicatorRows(indicator.worldBankCode, fetchImpl)
    const observations = sourceRows.flatMap(row => {
      const value = row.value
      const year = Number(row.date)
      const countryName = row.country?.value ?? 'Unknown'
      const countryCode = row.countryiso3code || (countryName === 'World' ? 'WLD' : '')
      if (value === null || !Number.isFinite(Number(value)) || !Number.isInteger(year) || !countryCode) return []

      const countryId = countryCode === 'WLD' ? null : matchCountryId(countryName, countryIds)
      return [{
        countryId,
        countryCode,
        countryName,
        year,
        value: Number(value),
        observationStatus: row.obs_status || null
      }]
    })

    result[indicator.id] = {
      worldBankCode: indicator.worldBankCode,
      sourceUrl: `https://api.worldbank.org/v2/country/all/indicator/${indicator.worldBankCode}?format=json`,
      retrievedAt,
      observations
    }
  }

  return {
    schemaVersion: 1,
    retrievedAt,
    provider: 'World Bank API',
    indicators: result,
    notice: null
  }
}

export async function refreshIndicators({ fetchImpl = fetch, now = new Date() } = {}) {
  const [indicators, countryData] = await Promise.all([
    readFile(indicatorsPath, 'utf8').then(JSON.parse),
    readFile(countriesPath, 'utf8').then(JSON.parse)
  ])
  const dataset = await buildIndicatorDataset({
    fetchImpl,
    countries: countryData.records,
    indicators,
    retrievedAt: now.toISOString()
  })
  await writeFile(outputPath, `${JSON.stringify(dataset, null, 2)}\n`)
  return dataset
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  refreshIndicators().then(dataset => {
    const counts = Object.entries(dataset.indicators).map(([id, series]) =>
      `${id}: ${series.observations.filter(row => row.countryId).length} mapped country-year observations`
    )
    process.stdout.write(`Refreshed ${counts.join('; ')}\n`)
  }).catch(error => {
    process.stderr.write(`Data refresh failed: ${error.message}\n`)
    process.exitCode = 1
  })
}
