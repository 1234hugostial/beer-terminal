import test from 'node:test'
import assert from 'node:assert/strict'
import { buildIndicatorDataset } from './refresh-indicators.mjs'

const indicators = [
  { id: 'beer-volume', worldBankCode: null },
  { id: 'alcohol-per-capita', worldBankCode: 'SH.ALC.PCAP.LI' }
]
const countries = [
  { id: '056', name: 'Belgium' },
  { id: '840', name: 'United States of America' },
  { id: '180', name: 'Dem. Rep. Congo' }
]

test('maps country-year observations, keeps zero values, and leaves aggregates unmapped', async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => [{
      pages: 1
    }, [
      { countryiso3code: 'BEL', country: { value: 'Belgium' }, date: '2022', value: 0, obs_status: '' },
      { countryiso3code: 'USA', country: { value: 'United States' }, date: '2022', value: 8.4, obs_status: 'E' },
      { countryiso3code: 'COD', country: { value: 'Congo, Dem. Rep.' }, date: '2020', value: 1.2, obs_status: '' },
      { countryiso3code: '', country: { value: 'World' }, date: '2022', value: 5.1, obs_status: '' },
      { countryiso3code: 'BEL', country: { value: 'Belgium' }, date: '2021', value: null, obs_status: '' }
    ]]
  })

  const dataset = await buildIndicatorDataset({ fetchImpl, countries, indicators, retrievedAt: '2026-12-16T00:00:00.000Z' })
  const observations = dataset.indicators['alcohol-per-capita'].observations

  assert.equal(observations.length, 4)
  assert.deepEqual(observations.map(row => row.countryId), ['056', '840', '180', null])
  assert.equal(observations[0].value, 0)
  assert.equal(observations[3].countryCode, 'WLD')
  assert.equal(observations[3].value, 5.1)
  assert.equal(dataset.indicators['beer-volume'], undefined)
})

test('fails explicitly when the source response is not successful', async () => {
  await assert.rejects(
    buildIndicatorDataset({
      fetchImpl: async () => ({ ok: false, status: 503 }),
      countries,
      indicators: [indicators[1]]
    }),
    /HTTP 503/
  )
})

test('rejects malformed source payloads instead of silently publishing empty data', async () => {
  await assert.rejects(
    buildIndicatorDataset({
      fetchImpl: async () => ({ ok: true, json: async () => ({ error: 'unavailable' }) }),
      countries,
      indicators: [indicators[1]]
    }),
    /invalid response/
  )
})
