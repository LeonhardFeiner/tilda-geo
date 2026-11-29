import { describe, expect, it, test } from 'vitest'
import {
  formatGapKm,
  csvField,
  formatMapMetricValue,
  formatMinutes,
  assessBikeDataQuality,
  BIKELANE_TAG_LABELS,
  bikelaneCategoryTags,
  bikelaneLengthsFor,
  computeFilteredLengths,
  directionUncertainty,
  listFilteredBikelaneClassLengths,
  highwayClassDefinition,
  listFilteredBikelaneTagLengths,
  listFilteredHighwayTagLengths,
  mainRoadBreakdown,
  mainRoadGapByAuthority,
  independentBikeKm,
  RADINFRA_DEFAULT_FILTER,
  ROAD_TAG_LABELS,
} from './statsClassSums'

const road = (km: number) => ({ residential: km })

describe('assessBikeDataQuality', () => {
  it('calls clearly tagged infrastructure good', () => {
    const q = assessBikeDataQuality(road(100), { cycleway_isolated: 9, needsClarification: 1 })
    expect(q).toMatchObject({ level: 'good', unclearKm: 1, bikeKm: 10 })
  })

  it('flags a mixed and a poor share at the thresholds', () => {
    expect(
      assessBikeDataQuality(road(100), { cycleway_isolated: 85, needsClarification: 15 })?.level,
    ).toBe('mixed')
    expect(
      assessBikeDataQuality(road(100), { cycleway_isolated: 6, needsClarification: 4 })?.level,
    ).toBe('poor')
  })

  it('does not judge tagging on a sliver of infrastructure', () => {
    expect(assessBikeDataQuality(road(10), { needsClarification: 0.9 })).toBeNull()
  })

  it('reports a real road network with almost no bike infrastructure as sparse', () => {
    expect(assessBikeDataQuality(road(60), { cycleway_isolated: 0.2 })).toMatchObject({
      level: 'sparse',
      roadKm: 60,
    })
    expect(assessBikeDataQuality(road(60), null)?.level).toBe('sparse')
  })

  it('leaves a tiny network without bike infrastructure alone', () => {
    expect(assessBikeDataQuality(road(5), null)).toBeNull()
  })
})

describe('readable type labels', () => {
  it('names every highway value and every bikelane category the classes are built from', () => {
    for (const tag of Object.keys(highwayClassDefinition))
      expect(ROAD_TAG_LABELS[tag], tag).toBeTruthy()
    for (const tags of Object.values(bikelaneCategoryTags)) {
      for (const tag of tags) expect(BIKELANE_TAG_LABELS[tag], tag).toBeTruthy()
    }
  })

  it('keeps the raw key next to the readable label', () => {
    const [road] = listFilteredHighwayTagLengths({ service_alley: 2 }, RADINFRA_DEFAULT_FILTER)
    expect(road).toMatchObject({
      id: 'service_alley',
      label: 'Gasse / Hinterhofzufahrt',
      key: 'service_alley',
    })
    const [bike] = listFilteredBikelaneTagLengths(
      { cyclewayOnHighway_advisory: 3 },
      RADINFRA_DEFAULT_FILTER,
    )
    expect(bike).toMatchObject({ label: 'Schutzstreifen', key: 'cyclewayOnHighway_advisory' })
  })
})

describe('mainRoadBreakdown', () => {
  const roads = {
    'primary|bund': 10,
    'secondary|land': 20,
    'tertiary|kreis': 30,
    'tertiary|gemeinde': 10,
    'residential|gemeinde': 200,
    'trunk|autobahn': 5,
  }
  const bikes = {
    'primary|bund': 5,
    'secondary|land': 2,
    'residential|gemeinde': 40,
    independent: 100,
  }

  it('counts only main roads and bike km along them', () => {
    const b = mainRoadBreakdown(roads, bikes)
    expect(b?.roadKm).toBe(75)
    expect(b?.bikeKm).toBe(7)
    expect(b?.pct).toBeCloseTo((7 / 75) * 100)
    expect(b?.byAuthority.map((r) => [r.authority, r.roadKm, r.bikeKm])).toEqual([
      ['bund', 15, 5],
      ['land', 20, 2],
      ['kreis', 30, 0],
      ['gemeinde', 10, 0],
    ])
  })

  it('is null without the per-road columns or without main roads', () => {
    expect(mainRoadBreakdown(undefined, undefined)).toBeNull()
    expect(mainRoadBreakdown({ 'residential|gemeinde': 5 }, {})).toBeNull()
  })

  it('splits the gap by each authority’s own shortfall', () => {
    const b = mainRoadBreakdown(roads, bikes)!
    const g = mainRoadGapByAuthority(b, 40)
    expect(g.totalGapKm).toBeCloseTo(0.4 * 75 - 7)
    // shortfalls: bund 1, land 6, kreis 12, gemeinde 4 → 23
    const byA = Object.fromEntries(g.byAuthority.map((r) => [r.authority, r.gapKm]))
    expect(byA.kreis).toBeCloseTo((23 * 12) / 23)
    expect(Object.values(byA).reduce((a, x) => a + x, 0)).toBeCloseTo(g.totalGapKm)
  })

  it('never reports a road as more than fully covered', () => {
    const b = mainRoadBreakdown(
      { 'primary|land': 0.01, 'tertiary|kreis': 10 },
      { 'primary|land': 1 },
    )
    expect(b?.byAuthority[0]).toMatchObject({ authority: 'land', bikeKm: 0.01, pct: 100 })
    expect(b?.bikeKm).toBeCloseTo(0.01)
  })

  it('reports bike km away from roads', () => {
    expect(independentBikeKm(bikes)).toBe(100)
    expect(independentBikeKm(null)).toBe(0)
  })
})

describe('csvField', () => {
  test('quotes only when needed, for either separator', () => {
    expect(csvField(null, ',')).toBe('')
    expect(csvField('Musterstadt, "Alt"', ',')).toBe('"Musterstadt, ""Alt"""')
    expect(csvField('a;b', ',')).toBe('a;b')
    expect(csvField('a;b', ';')).toBe('"a;b"')
    expect(csvField('zwei\nZeilen', ';')).toBe('"zwei\nZeilen"')
    expect(csvField(12.5, ';')).toBe('12.5')
  })
})

describe('formatters', () => {
  test('minutes', () => {
    expect(formatMinutes(7.46)).toBe('7,5 min')
    expect(formatMinutes(34.2)).toBe('34 min')
    expect(formatMinutes(130)).toBe('2 h 10 min')
    expect(formatMinutes(120)).toBe('2 h')
  })
  test('map metric values carry their unit', () => {
    expect(formatMapMetricValue(null, 'bikeShare')).toBe('–')
    expect(formatMapMetricValue(2.5, 'modelGap')).toMatch(/^\+2,5\d*$/)
    expect(formatMapMetricValue(648.7, 'cars')).toBe('649 Pkw')
    expect(formatMapMetricValue(6.191, 'rent')).toBe('6,19 €/m²')
    expect(formatMapMetricValue(-1200, 'commuters')).toBe('-1.200')
    expect(formatMapMetricValue(61.4, 'mappingDepth')).toBe('61 %')
    expect(formatMapMetricValue(26.2, 'busyFederalCovered')).toBe('26 %')
    expect(formatMapMetricValue(32.3, 'busyRoadsCovered')).toBe('32 %')
    expect(formatMapMetricValue(2553.2, 'density')).toBe('2.553 /km²')
    expect(formatMapMetricValue(13, 'stationBike')).toBe('13 min')
  })
})

describe('formatGapKm', () => {
  it('leads with the road length and adds the per-direction length it was counted in', () => {
    expect(formatGapKm(22.5)).toBe(
      '11 km Radweg für beide Richtungen (22,5 km je Fahrtrichtung gezählt)',
    )
    expect(formatGapKm(3)).toBe(
      '1,5 km Radweg für beide Richtungen (3 km je Fahrtrichtung gezählt)',
    )
  })
})

describe('likely direction (bikelane_length_likely)', () => {
  const tagged = { footAndCyclewayShared_adjoining: 4, cyclewayOnHighway_advisory: 2 }
  const likely = { footAndCyclewayShared_adjoining: 3 }
  const off = { ...RADINFRA_DEFAULT_FILTER, likelyDirection: false }

  it('is on by default and adds the extra km per category', () => {
    expect(RADINFRA_DEFAULT_FILTER.likelyDirection).toBe(true)
    expect(bikelaneLengthsFor(tagged, likely, RADINFRA_DEFAULT_FILTER)).toEqual({
      footAndCyclewayShared_adjoining: 7,
      cyclewayOnHighway_advisory: 2,
    })
    expect(computeFilteredLengths(road(100), tagged, RADINFRA_DEFAULT_FILTER, likely).bikeKm).toBe(
      9,
    )
  })

  it('counts as tagged when switched off or without data', () => {
    expect(computeFilteredLengths(road(100), tagged, off, likely).bikeKm).toBe(6)
    expect(computeFilteredLengths(road(100), tagged, RADINFRA_DEFAULT_FILTER).bikeKm).toBe(6)
    expect(computeFilteredLengths(road(100), tagged, RADINFRA_DEFAULT_FILTER, null).bikeKm).toBe(6)
  })

  it('applies to the class breakdown too, so its rows add up to the value', () => {
    const rows = listFilteredBikelaneClassLengths(tagged, RADINFRA_DEFAULT_FILTER, likely)
    expect(rows.reduce((t, r) => t + r.km, 0)).toBe(9)
    const tagRows = listFilteredBikelaneTagLengths(tagged, RADINFRA_DEFAULT_FILTER, likely)
    expect(tagRows.find((r) => r.key === 'footAndCyclewayShared_adjoining')?.km).toBe(7)
  })
})

describe('directionUncertainty (bikelane_length_implicit)', () => {
  // 4 km tagged shared path of which 3 km have no direction tag: 2 km away from roads / outside
  // settlements (counted twice with the setting), 1 km inside beside a road.
  const tagged = { footAndCyclewayShared_adjoining: 4, cyclewayOnHighway_advisory: 2 }
  const implicit = { footAndCyclewayShared_adjoining: 3 }
  const likely = { footAndCyclewayShared_adjoining: 2 }

  it('splits the km and gives the value for one way, the setting and both ways', () => {
    const d = directionUncertainty(road(100), tagged, implicit, likely, RADINFRA_DEFAULT_FILTER)
    expect(d).toMatchObject({ implicitKm: 3, twoWayKm: 2, oneWayKm: 1 })
    expect(d?.minPer100).toBeCloseTo(6)
    expect(d?.likelyPer100).toBeCloseTo(8)
    expect(d?.maxPer100).toBeCloseTo(9)
  })

  it('only counts the classes the filter counts', () => {
    const filter = {
      ...RADINFRA_DEFAULT_FILTER,
      bikelane: { ...RADINFRA_DEFAULT_FILTER.bikelane, bike_next_to_foot_traffic: false },
    }
    expect(directionUncertainty(road(100), tagged, implicit, likely, filter)).toBeNull()
  })

  it('is null without paths lacking a direction or without roads', () => {
    expect(
      directionUncertainty(road(100), tagged, null, likely, RADINFRA_DEFAULT_FILTER),
    ).toBeNull()
    expect(directionUncertainty({}, tagged, implicit, likely, RADINFRA_DEFAULT_FILTER)).toBeNull()
  })
})
