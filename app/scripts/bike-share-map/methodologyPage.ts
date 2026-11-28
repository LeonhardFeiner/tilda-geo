import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SHARE_PAGE_BASE_URL, UNFALLATLAS_YEAR } from './constants'
import { DATA_DOWNLOAD_COLUMNS } from './dataDownload'
import {
  LANDKREIS_PEER_LABELS,
  POPULATION_BANDS,
  URBANIZATION_LABELS,
  type UrbanizationCode,
} from './demographicPeers'
import {
  CAR_SECONDS_PER_KM,
  CLOSE_FROM_SAFETY,
  CLOSED_STRESS,
  STRESS_WEIGHT,
} from './detourRouting'
import { authorDisclosureHtml } from './legalPage'
import { REGIOSTAR_DUMMIES, STRUCTURAL_MODEL_CONFIGS } from './rankingDisplay'
import { siteIconHeadLinks } from './siteIcon'
import { COUNTING_VERSION, DISPLAY_COUNTING_VERSION } from './snapshotHistory'
import { BIKELANE_CLASS_LABELS, BIKELANE_CLASS_ORDER, ROAD_CLASS_LABELS } from './statsClassSums'
import { visitCounterHeadScript } from './visitCounter'

export type MethodologyPageInput = {
  /** "Stand" shown for the underlying OpenStreetMap data (geojson refresh date). */
  dataDateLabel: string
  /** Nationwide bike-infra share (%) under the default counting filter, or null if unknown. */
  nationalSharePct: number | null
  /** Deutschland with every direction as tagged (no direction assumption). */
  nationalSharePctAsTagged?: number | null
  /** How many Gemeinden carry a demographic-peer comparison (0 = feature disabled this build). */
  peerGemeindeCount: number
  peerKreisCount: number
  projectLead: string
  sourceRepoUrl: string
  /** Link back to the interactive map (relative). */
  viewerHref: string
  /** The per-region CSV written by buildViewer, or null when the build had no stats. */
  dataDownload?: { href: string; excelHref: string; rowCount: number } | null
  /** ISO day the expectation model was fitted; defaults to the header of the generated config. */
  modelFitDate?: string | null
  /** Public URL of the viewer, for the citation line. */
  siteUrl?: string
}

/**
 * fitExtendedModel.ts stamps "Fitted on YYYY-MM-DD" into the header of the generated config; the
 * config itself carries no date field. Null when the file cannot be read.
 */
export function readModelFitDate(): string | null {
  try {
    const src = readFileSync(
      fileURLToPath(new URL('./structuralModelConfigs.generated.ts', import.meta.url)),
      'utf8',
    )
    return /Fitted on (\d{4}-\d{2}-\d{2})/.exec(src)?.[1] ?? null
  } catch {
    return null
  }
}

const DE_MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

/** "2026-11-03" → "03.11.2026"; anything else is passed through. */
export function formatIsoDateDe(iso: string | null | undefined) {
  const m = iso && /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : (iso ?? null)
}

/** "share-2026-10" → "Oktober 2026" (the month a counting version was introduced). */
export function countingVersionMonth(version: string) {
  const m = /(\d{4})-(\d{2})$/.exec(version)
  const month = m ? DE_MONTHS[Number(m[2]) - 1] : undefined
  return m && month ? `${month} ${m[1]}` : version
}

/**
 * What each counting version denotes, newest first. A new entry whenever COUNTING_VERSION in
 * snapshotHistory.ts is bumped; the version string names the month it was introduced.
 */
export const COUNTING_VERSION_CHANGES: ReadonlyArray<{ version: string; text: string }> = [
  {
    version: 'richtung-2026-11',
    text:
      'Radwege ohne Richtungsangabe zählen außerorts sowie innerorts abseits von Straßen in beide Richtungen ' +
      '(<a href="#fahrtrichtung">wahrscheinliche Fahrtrichtung</a>, in den Einstellungen abschaltbar). ' +
      'Längenmessung sonst wie <code>share-2026-10</code>; die Veränderung über die Zeit zählt weiter ' +
      'nach <code>share-2026-10</code>, also mit den Richtungen wie eingetragen.',
  },
  {
    version: 'share-2026-10',
    text:
      'Längen werden an Gemeinde- und Kreisgrenzen anteilig aufgeteilt (ein Weg zählt in jedem Gebiet ' +
      'mit dem Teil seiner Länge, der dort liegt) und nicht mehr auf ganze Kilometer gerundet. ' +
      'Zählschema wie radinfra.de, aber für alle Verwaltungsebenen. Zeitvergleiche werden nur ' +
      'zwischen Datenständen derselben Zählversion gezeigt.',
  },
]

const OSM_TAGGING_URL = 'https://wiki.openstreetmap.org/wiki/DE:Fahrradinfrastruktur'
const TILDA_URL = 'https://tilda-geo.de'
const RADINFRA_URL = 'https://radinfra.de'
const RADINFRA_STATS_URL = 'https://radinfra.de/statistik/'
const DESTATIS_URL =
  'https://www.destatis.de/DE/Themen/Laender-Regionen/Regionales/Gemeindeverzeichnis/_inhalt.html'
const DEGURBA_URL = 'https://ec.europa.eu/eurostat/de/web/degree-of-urbanisation'

/** The page's default counting (wahrscheinliche Fahrtrichtung); `standard` is the as-tagged twin. */
const STD_MODEL = STRUCTURAL_MODEL_CONFIGS.standardLikely
const STD_MODEL_AS_TAGGED = STRUCTURAL_MODEL_CONFIGS.standard

/** RegioStaR dummies of the standard model, in words: "Metropole, Regiopole/Großstadt +5,96 …". */
function regioStarBetaList() {
  const names: Record<keyof typeof REGIOSTAR_DUMMIES, string> = {
    regio7172: 'Metropole, Regiopole und Großstadt',
    regio73: 'Stadtregion, Mittelstadt und städtischer Raum',
    regio74: 'Stadtregion, kleinstädtisch, dörflich',
    regio75: 'ländliche Region, zentrale Stadt',
    regio76: 'ländliche Region, städtischer Raum',
  }
  return (Object.keys(names) as Array<keyof typeof names>)
    .map((k) => {
      const se = STD_MODEL.betaSe?.[k]
      const unclear = se != null && Math.abs(STD_MODEL.betas[k]) < 2 * se
      return `${names[k]} ${beta(STD_MODEL.betas[k])}${se != null ? ` ± ${de(se, 2)}` : ''}&nbsp;km${unclear ? ' (kein klarer Effekt)' : ''}`
    })
    .join(', ')
}
const PRIMARY_MODEL = STRUCTURAL_MODEL_CONFIGS.primaryLikely

/** German number, e.g. 61,9 or 10.500. */
const de = (v: number, digits = 1) =>
  v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })
/** Signed coefficient with a real minus sign, e.g. −0,4745. */
const beta = (v: number) => (v < 0 ? '−' : '+') + de(Math.abs(v), 4)
/** β ± cluster-robust standard error; "(kein klarer Effekt)" when |β| < 2 SE. */
const betaSe = (key: keyof typeof STD_MODEL.betas) => {
  const b = STD_MODEL.betas[key]
  const se = STD_MODEL.betaSe?.[key]
  if (se == null) return beta(b)
  const unclear = Math.abs(b) < 2 * se
  return `${beta(b)} ± ${de(se, 4)}${unclear ? '<br /><small>kein klarer Effekt</small>' : ''}`
}

const LAND_NAMES: Record<string, string> = {
  'relation/62611': 'Baden-Württemberg',
  'relation/2145268': 'Bayern',
  'relation/62504': 'Brandenburg',
  'relation/62650': 'Hessen',
  'relation/28322': 'Mecklenburg-Vorpommern',
  'relation/62771': 'Niedersachsen',
  'relation/62761': 'NRW',
  'relation/62341': 'Rheinland-Pfalz',
  'relation/62372': 'Saarland',
  'relation/62467': 'Sachsen',
  'relation/62607': 'Sachsen-Anhalt',
  'relation/51529': 'Schleswig-Holstein',
  'relation/62366': 'Thüringen',
}

/** Flächenländer by baseline, with the national mean in its place (city states are their own share). */
function landBaselineList() {
  const entries: Array<[string, number]> = Object.entries(STD_MODEL.bundeslandBaselines).flatMap(
    ([id, v]) => (LAND_NAMES[id] ? [[LAND_NAMES[id], v] as [string, number]] : []),
  )
  entries.push(['Bundesmittel', STD_MODEL.baselinePct])
  return entries
    .sort((a, b) => b[1] - a[1])
    .map(([name, v]) => `${name} ${de(v)}&nbsp;km`)
    .join(', ')
}

function li(items: string[]): string {
  return `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`
}

function roadClassList(): string {
  return li([
    `<strong>${ROAD_CLASS_LABELS.motorway_like}</strong> – Autobahnen und ihre Zu-/Abfahrten (OSM <code>motorway</code>)`,
    `<strong>${ROAD_CLASS_LABELS.primary_like}</strong> – Bundes-, Land- und Kreisstraßen sowie wichtige innerörtliche Straßen, einschließlich autobahnähnlich ausgebauter Bundesstraßen (OSM <code>trunk</code>–<code>tertiary</code>)`,
    `<strong>${ROAD_CLASS_LABELS.secondary_like}</strong> – nicht klassifizierte und Erschließungswege (OSM <code>unclassified</code>, <code>service</code>)`,
    `<strong>${ROAD_CLASS_LABELS.residential_like}</strong> – Wohn-, Spiel- und Fahrradstraßen, Fußgängerzonen mit Kfz-Verkehr`,
  ])
}

function bikelaneClassList(): string {
  return li(BIKELANE_CLASS_ORDER.map((c) => `<strong>${BIKELANE_CLASS_LABELS[c]}</strong>`))
}

function peerBandList(): string {
  const bands = POPULATION_BANDS.map((b) => b.label).join(' · ')
  const tiers = (Object.keys(URBANIZATION_LABELS) as UrbanizationCode[])
    .map((k) => URBANIZATION_LABELS[k])
    .join(', ')
  return li([
    `<strong>Einwohnerzahl</strong> in ${POPULATION_BANDS.length} Klassen: ${bands}`,
    `<strong>Grad der Verstädterung</strong> (Destatis / <a href="${DEGURBA_URL}">Eurostat DEGURBA</a>): ${tiers}`,
  ])
}

/**
 * Standalone "Methodik & Datenquellen" page — served next to the viewer at r-less
 * `methodik.html`, linked from the viewer footer. Deliberately conservative about what the
 * numbers do and don't say, so the map holds up when a journalist or a Gemeinde pushes back.
 */
export function methodologyPageHtml(input: MethodologyPageInput): string {
  const national =
    input.nationalSharePct == null
      ? null
      : input.nationalSharePct.toLocaleString('de-DE', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })

  const modelFitDateLabel = formatIsoDateDe(
    input.modelFitDate === undefined ? readModelFitDate() : input.modelFitDate,
  )
  const siteUrl = input.siteUrl ?? SHARE_PAGE_BASE_URL

  const nationalBlock = national
    ? `<p class="lead">Bundesweit kommen auf 100&nbsp;km Straße rund <strong>${national}&nbsp;km</strong> Radinfrastruktur – Radwege und Radstreifen an der Straße ebenso wie eigenständige Wege abseits davon. Stand der OpenStreetMap-Daten: ${input.dataDateLabel}.</p>`
    : ''

  const peerSection =
    input.peerGemeindeCount > 0
      ? `<h2 id="vergleich">Vergleich mit ähnlichen Gemeinden</h2>
<p>Ein Landkreis mischt die Kreisstadt mit ihren Dörfern. Damit Gemeinden mit ähnlichen
Voraussetzungen nebeneinanderstehen, wird jede Gemeinde zusätzlich bundesweit mit Gemeinden
<em>derselben Größenklasse und Verstädterung</em> verglichen:</p>
${peerBandList()}
<p>Grundlage ist das <a href="${DESTATIS_URL}">Gemeindeverzeichnis des Statistischen Bundesamts</a>
(vierteljährlich). Der Vergleich erscheint für ${input.peerGemeindeCount.toLocaleString('de-DE')}
Gemeinden; sehr kleine Vergleichsgruppen (unter vier) werden nicht gezeigt.</p>
<p>Landkreise und kreisfreie Städte (${input.peerKreisCount.toLocaleString('de-DE')}) werden ebenso
bundesweit in Gruppen verglichen: ${Object.values(LANDKREIS_PEER_LABELS).join(', ')}. Grundlage sind
Einwohnerzahl und Fläche aus demselben Gemeindeverzeichnis.</p>
<p>Auf den geteilten
Vorschau-Seiten wird der Standard-Zählfilter verwendet, in der interaktiven Karte der gerade
eingestellte – beide Werte können daher leicht voneinander abweichen.</p>`
      : ''

  const downloadSection = input.dataDownload
    ? `<h2 id="download">Daten herunterladen</h2>
<p><a href="${input.dataDownload.href}" download><strong>Alle Gebiete als CSV</strong></a>
(${input.dataDownload.rowCount.toLocaleString('de-DE')} Zeilen, Stand der OpenStreetMap-Daten:
${input.dataDateLabel}) · <a href="${input.dataDownload.excelHref}" download>Variante für Excel</a>.
Eine Zeile je Verwaltungseinheit vom Bund bis zum Stadtbezirk, gerechnet
mit dem Standard-Zählfilter – dieselben Werte wie in der Karte mit Standard-Einstellungen.
Komma-getrennt, Dezimalpunkt, UTF-8; die Excel-Variante ist mit Semikolon und Dezimalkomma
geschrieben und öffnet sich per Doppelklick. Leere Felder bedeuten „kein Wert“. Der Dateiname enthält das
Datum des OSM-Datenstands. Mit der nächsten Aktualisierung wird die Datei ersetzt – wer die Zahlen
zitiert, speichert sich bitte eine eigene Kopie.</p>
<details><summary>Spalten</summary>
${li(Object.entries(DATA_DOWNLOAD_COLUMNS).map(([key, text]) => `<code>${key}</code> – ${text}`))}
</details>
<p><strong>Quellen &amp; Lizenzen:</strong></p>
${li([
  `Längen, Grenzen: © OpenStreetMap-Mitwirkende, <a href="https://opendatacommons.org/licenses/odbl/">ODbL</a> – die CSV ist damit eine Datenbank unter ODbL.`,
  `Bevölkerungsdichte, Miete, Alter, Eigentümerquote, Baualter, Radunfälle: © Statistisches Bundesamt (Destatis) bzw. Statistische Ämter des Bundes und der Länder (Gemeindeverzeichnis, Zensus 2022, Unfallatlas ${UNFALLATLAS_YEAR}), <a href="https://www.govdata.de/dl-de/by-2-0">dl-de/by-2-0</a>.`,
  `Bevölkerungsverteilung: Zensus 2022, Gitterzellen 100&nbsp;m, © Statistische Ämter des Bundes und der Länder, <a href="https://www.govdata.de/dl-de/by-2-0">dl-de/by-2-0</a>.`,
  `Pkw-Dichte: Kraftfahrt-Bundesamt, Statistik FZ 3.`,
  `Steuereinnahmekraft, Bevölkerungsentwicklung, Pendeldistanz, Haltestellen mit dichtem Takt, Fahrzeiten zu Schule und Supermarkt: <a href="https://www.deutschlandatlas.bund.de">Deutschlandatlas</a> (BMWSB/BBSR; Daten: Statistische Ämter des Bundes und der Länder, BBSR-Raumbeobachtung, Bundesagentur für Arbeit, Thünen-Erreichbarkeitsmodell © OpenStreetMap-Mitwirkende).`,
  `Raumtyp: Regionalstatistische Raumtypologie (RegioStaR), © Bundesministerium für Verkehr (BMDV), <a href="https://www.govdata.de/dl-de/by-2-0">dl-de/by-2-0</a>.`,
  `Verkehrsmengen Bundesstraßen (bundesweit): Straßenverkehrszählung 2021, Quelle: Bundesanstalt für Straßenwesen (BASt).`,
  `Pendler: Statistik der Bundesagentur für Arbeit.`,
  `Verkehrsmengen (nur Bayern): Straßenverkehrszählung 2021, <a href="https://www.baysis.bayern.de/internet/verdat/svz/">BAYSIS</a>, © Bayerische Straßenbauverwaltung, <a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a>.`,
  `Geländehöhe und -neigung, Höhenmeter der Umweg-Karte: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen/AWS Terrain Tiles</a> (u.&nbsp;a. SRTM, EU-DEM).`,
])}`
    : ''

  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Methodik &amp; Datenquellen – Radinfra-Vergleich</title>
${siteIconHeadLinks()}
${visitCounterHeadScript()}
<meta name="description" content="Wie der Radinfra-Vergleich rechnet: Datenquellen, Zählweise und die Grenzen der Aussagekraft." />
<meta name="robots" content="index,follow" />
<style>
  :root { color-scheme: light; }
  body {
    margin: 0; background: #f6f7f5; color: #1f2421;
    font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  main { max-width: 44rem; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font-size: 1.7rem; line-height: 1.25; margin: 0 0 4px; }
  .sub { color: #5c6560; margin: 0 0 24px; }
  h2 { font-size: 1.2rem; margin: 34px 0 8px; border-top: 1px solid #e2e4e0; padding-top: 22px; }
  h3 { font-size: 1.02rem; margin: 18px 0 6px; }
  p { margin: 0 0 12px; }
  ul { margin: 0 0 14px; padding-left: 1.3em; }
  li { margin: 3px 0; }
  code { background: #eceee9; padding: 1px 4px; border-radius: 3px; font-size: 0.9em; }
  a { color: #1b6e4b; }
  .lead {
    background: #e9f3ee; border: 1px solid #bfe0cd; border-radius: 8px;
    padding: 12px 14px; font-size: 1.05rem;
  }
  .back { display: inline-block; margin-bottom: 20px; font-weight: 600; text-decoration: none; }
  .caveat { background: #fdf6e9; border: 1px solid #efd9ac; border-radius: 8px; padding: 12px 14px; }
  .table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  table.model-table { width: 100%; border-collapse: collapse; margin: 14px 0 18px; font-size: 0.95rem; }
  table.model-table th { text-align: left; padding: 6px 8px; border-bottom: 2px solid #cbd5e1; font-weight: 600; }
  table.model-table td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
  table.model-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
  table.model-table th.num { text-align: right; }
  footer { margin-top: 40px; padding-top: 18px; border-top: 1px solid #e2e4e0; color: #5c6560; font-size: 0.9rem; }
  .toc { font-size: 0.9rem; line-height: 1.9; margin: 0 0 20px; color: #5c6560; }
  h2 { scroll-margin-top: 16px; }
  @media print {
    .back, .toc { display: none; }
    a { color: inherit; text-decoration: none; }
    h2 { break-after: avoid; }
    table, .lead, .caveat { break-inside: avoid; }
  }
</style>
</head>
<body>
<main>
  <a class="back" href="${input.viewerHref}">&larr; Zur Karte</a>
  <h1>Methodik &amp; Datenquellen</h1>
  <p class="sub">Was die Zahlen sagen – und was nicht.</p>
  <nav class="toc" aria-label="Inhalt">
    <a href="#karte">Was zeigt die Karte?</a> · <a href="#daten">Datenquellen</a> ·
    <a href="#zaehlung">Zählung</a> · <a href="#hauptverkehr">Hauptverkehrsstraßen</a> ·
    <a href="#zeit">Veränderung</a> · <a href="#landstrassen">Landstraßen</a> ·
    <a href="#modell">Erwartungswert-Modell</a> · <a href="#umweg">Umwege</a> ·
    <a href="#grenzen">Grenzen der Aussagekraft</a> · <a href="#autor">Wer steht dahinter?</a> ·
    <a href="#version">Version und Zitierweise</a>
  </nav>

  ${nationalBlock}

  <h2 id="karte">Was zeigt die Karte?</h2>
  <p>Für jede Verwaltungseinheit die <strong>Kilometer Radinfrastruktur je 100&nbsp;km
  Straße</strong>. Ein Wert von 20 heißt: Auf 100&nbsp;km Straße kommen 20&nbsp;km
  Radwege, Schutzstreifen, Fahrradstraßen o.&nbsp;Ä. Mitgezählt werden auch eigenständige Radwege
  abseits von Straßen; der Wert ist daher kein Anteil der Straßen mit Radweg (und wird deshalb
  nicht in Prozent angegeben), sondern ein Maß dafür, wie viel Radinfrastruktur es im Verhältnis
  zum Straßennetz gibt. Legende und Rangliste zeigen die Zahl ohne Einheit.</p>
  <p>Der Wert misst <em>Vorhandensein</em>, nicht Qualität, Breite oder Netzzusammenhang. Über
  den Zählfilter lassen sich einzelne Kategorien (z.&nbsp;B. nur baulich getrennte Radwege) ein-
  und ausschließen.</p>

  <h2 id="daten">Datenquellen</h2>
  ${li([
    `<strong>Straßen und Radinfrastruktur:</strong> <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> (ODbL), aufbereitet mit <a href="${input.sourceRepoUrl}">tilda-geo</a> / <a href="${TILDA_URL}">TILDA</a>. Stand der hier verwendeten Auswertung: ${input.dataDateLabel}.`,
    `<strong>Verwaltungsgrenzen:</strong> OpenStreetMap-Relationen (<code>boundary=administrative</code>) auf den Ebenen Land, Regierungsbezirk, (Land-)Kreis und Gemeinde.`,
    `<strong>Einwohnerzahl &amp; Verstädterung:</strong> <a href="${DESTATIS_URL}">Gemeindeverzeichnis</a> des Statistischen Bundesamts, über den amtlichen Regionalschlüssel mit den OSM-Gemeinden verknüpft.`,
    `<strong>Verkehrsmengen (nur Bayern):</strong> <a href="https://www.baysis.bayern.de/internet/verdat/svz/">Straßenverkehrszählung 2021</a> der Bayerischen Straßenbauverwaltung (BAYSIS, CC BY 4.0) – durchschnittlicher täglicher Kfz-Verkehr (DTV) je Zählabschnitt von Bundes-, Staats- und Kreisstraßen.`,
    `<strong>Verkehrsmengen auf Bundesstraßen (bundesweit):</strong> <a href="https://www.bast.de/DE/Publikationen/Statistik/Verkehrsdaten/Manuelle-Zaehlung.html">Straßenverkehrszählung 2021</a> der Bundesanstalt für Straßenwesen (BASt) – fließt auch in das Erwartungsmodell ein.`,
    `<strong>Miete, Altersstruktur, Eigentümerquote, Baualter, Einwohnerverteilung:</strong> Zensus 2022 (Gemeindeergebnisse und 100-m-Gitterzellen für die Entfernung zum nächsten Bahn-/Tramhalt). Baualter: Anteil der Wohnungen in Gebäuden mit Baujahr 2000 oder später.`,
    `<strong>Gemeindefinanzen, Bevölkerungsentwicklung, Pendeln, Erreichbarkeit:</strong> <a href="https://www.deutschlandatlas.bund.de">Deutschlandatlas</a> des Bundes – Steuereinnahmekraft je Einwohner (2024), Bevölkerungsentwicklung 2019–2024, mittlere Pendeldistanz und Anteil der Einwohner an Haltestellen mit mindestens 20 Abfahrten am Tag (beide je Gemeindeverband) sowie Pkw-Fahrzeiten zur nächsten Grundschule, weiterführenden Schule und zum Supermarkt (Thünen-Erreichbarkeitsmodell). Kreise und Länder: einwohnergewichtetes Mittel ihrer Gemeinden.`,
    `<strong>Raumtyp:</strong> <a href="https://bmdv.bund.de/SharedDocs/DE/Artikel/G/regionalstatistische-raumtypologie.html">Regionalstatistische Raumtypologie (RegioStaR 7)</a> des BMDV, Gebietsstand 2020 – ordnet jede Gemeinde nach ihrer Größe und Funktion und nach der Region um sie herum ein. Gemeinden, die seit 2020 fusioniert wurden, haben keinen Typ.`,
    `<strong>Pkw-Dichte, Radunfälle, Pendler:</strong> Kraftfahrt-Bundesamt (FZ 3), Unfallatlas der Statistischen Ämter (${UNFALLATLAS_YEAR}), Statistik der Bundesagentur für Arbeit. Radunfälle mit Personenschaden werden je 10.000 Einwohner angegeben; das ist kein Risikomaß, weil das Radverkehrsaufkommen unbekannt ist – wo mehr Rad gefahren wird, gibt es bei gleichem Risiko mehr Unfälle.`,
    `<strong>Siehe auch:</strong> die <a href="${RADINFRA_STATS_URL}">Statistik von radinfra.de</a>, auf deren Zählschema diese Auswertung aufbaut.`,
  ])}

  <h2 id="strassen">Wie werden Straßen gezählt?</h2>
  <p>Aus den OSM-Straßentypen (<code>highway=*</code>) werden vier Gruppen gebildet:</p>
  ${roadClassList()}
  <p>Reine Fuß- und Radwege ohne begleitende Fahrbahn zählen <strong>nicht</strong> zur
  Straßenlänge – sonst würde ein gut ausgebautes Radnetz den eigenen Nenner vergrößern.</p>

  <h2 id="zaehlung">Wie wird Radinfrastruktur gezählt?</h2>
  <p>Die Klassifizierung folgt dem Schema von <a href="${RADINFRA_URL}">radinfra.de</a> bzw. TILDA
  (<a href="${OSM_TAGGING_URL}">OSM-Radverkehrs-Tagging</a>). Gezählt wird die Länge aller Wege
  dieser Kategorien:</p>
  ${bikelaneClassList()}
  <p>Der Hauptwert setzt die <strong>gesamte</strong> Länge der Radinfrastruktur ins Verhältnis zur
  Straßenlänge – auch selbstständige Wege abseits von Straßen (z.&nbsp;B. durch Felder oder Parks)
  zählen mit. Längen werden je Fahrtrichtung gezählt: Eine Straße mit Gegenverkehr zählt doppelt,
  eine Einbahnstraße und jede Fahrbahn einer Autobahn einfach; ein Radfahrstreifen auf jeder Seite
  zählt je Seite einfach. Bei Wegen entscheidet das OpenStreetMap-Tag <code>oneway</code>: Mit
  <code>oneway=no</code> zählt ein Weg doppelt, mit <code>oneway=yes</code> einfach. Fehlt das Tag,
  gilt die TILDA-Regel: Gemeinsame und getrennte Geh- und Radwege sowie Gehwege mit „Rad frei“, die
  neben einer Straße verlaufen könnten, zählen <strong>einfach</strong> – auch wenn sie in beide
  Richtungen befahren werden dürfen. Reine Radwege (Zeichen 237), Wege abseits von Straßen und
  unklar getaggte Wege zählen ohne Tag doppelt. Die Regel gilt überall gleich; für eine einzelne
  Gemeinde kann sie den Wert aber spürbar verschieben, denn ein nachgetragenes
  <code>oneway=no</code> verdoppelt die gezählte Länge eines solchen Wegs. Deshalb gilt auf dieser
  Seite standardmäßig eine zusätzliche Annahme: Außerorts und abseits von Straßen zählen solche Wege
  auch ohne Tag doppelt (<a href="#fahrtrichtung">wahrscheinliche Fahrtrichtung</a>).
  Beidseitige Radinfrastruktur an einer Straße mit Gegenverkehr ergibt so 100&nbsp;km je 100&nbsp;km
  Straße; zwei Zweirichtungsradwege, einer auf jeder Seite, ergeben 200. Werte über 100 kommen
  deshalb vor, vor allem bei sehr kleinen Straßennetzen; in der CSV sind sie mit
  <code>hinweise=anteil_ueber_100</code> gekennzeichnet.
  Ein Weg, der über eine Gemeinde- oder Kreisgrenze führt, zählt auf jeder Seite mit dem Teil seiner
  Länge, der dort liegt.</p>

  <h2 id="fahrtrichtung">Wahrscheinliche Fahrtrichtung</h2>
  <p>Bei vielen Radwegen fehlt in OpenStreetMap die Angabe, ob sie in beide Richtungen befahren
  werden dürfen. Ohne Angabe zählt ein Weg neben einer Straße nur einfach (siehe oben). Wo die
  Richtung eingetragen ist, zeigt sich aber ein klares Muster. Anteil der Radwege, die in beide
  Richtungen freigegeben sind, unter allen Radwegen <em>mit</em> Richtungsangabe in Bayern
  (OSM-Daten vom 23.11.2026):</p>
  ${li([
    '<strong>abseits von Straßen</strong> (mehr als 25&nbsp;m von der nächsten Straße): 91&nbsp;% (693 von 762&nbsp;km)',
    '<strong>außerorts</strong> neben einer Straße: 93&nbsp;% (1.193 von 1.284&nbsp;km)',
    '<strong>innerorts</strong> neben einer Straße: 41&nbsp;% (1.121 von 2.738&nbsp;km)',
  ])}
  <p>Deshalb zählen Radwege ohne Richtungsangabe auf dieser Seite <strong>außerorts sowie innerorts
  abseits von Straßen in beide Richtungen</strong>; innerorts neben einer Straße bleibt es bei einer
  Richtung. Wie viele Kilometer je Gebiet ohne Richtungsangabe sind und zwischen welchen Werten der
  Wert damit liegen kann (alle in eine Richtung bis alle in beide), steht auf der Karte unter
  „Mehr Zahlen“. Radfahrstreifen auf
  der Fahrbahn, Fahrradstraßen und Wege mit <code>oneway=yes</code> sind nicht betroffen, und jede
  eingetragene Richtung hat Vorrang. „Innerorts“ heißt: innerhalb der Siedlungsflächen, die TILDA
  aus OpenStreetMap ableitet (bebaute Flächen und Wohngebiete). Ein Weg, der aus einem Ort
  hinausführt, zählt mit dem Teil außerhalb doppelt; gemessen wird in 10-m-Schritten.
  ${
    input.nationalSharePct != null && input.nationalSharePctAsTagged != null
      ? `Bundesweit ergibt das ${input.nationalSharePct.toLocaleString('de-DE', { maximumFractionDigits: 1 })}&nbsp;km
  Radinfrastruktur je 100&nbsp;km Straße statt ${input.nationalSharePctAsTagged.toLocaleString('de-DE', { maximumFractionDigits: 1 })}&nbsp;km mit den Richtungen wie eingetragen.`
      : ''
  }</p>
  <p>Die Annahme lässt sich in den <strong>Einstellungen</strong> unter „Fahrtrichtung“ abschalten
  (Link-Zusatz <code>?richtung=eingetragen</code>). Das Erwartungswert-Modell ist für beide
  Zählweisen eigens geschätzt, damit Wert und Erwartung immer gleich gezählt sind. Die Veränderung
  über die Zeit zählt immer mit den Richtungen wie eingetragen, weil ältere Datenstände keine
  Siedlungsflächen kennen. Am genauesten wird der Wert, wenn die Richtung in OpenStreetMap
  eingetragen ist (<code>oneway=no</code> bzw. <code>cycleway:right:oneway=no</code>).</p>

  <h2 id="hauptverkehr">Hauptverkehrsstraßen und Zuständigkeit</h2>
  <p>Eigenständige Radwege abseits von Straßen zählen im Hauptwert voll mit – oft sind sie sogar
  die angenehmere Verbindung. Ergänzend zeigt die Detailkarte, wie gut die
  <strong>Hauptverkehrsstraßen</strong> selbst ausgestattet sind: die Kilometer Radinfrastruktur je 100&nbsp;km Hauptverkehrsstraße (OSM <code>trunk</code>, <code>primary</code>,
  <code>secondary</code>, <code>tertiary</code>), gezählt wird Radinfrastruktur daneben oder darauf. Dafür wird
  jeder Radweg der Straße zugeordnet, an der er verläuft: Radfahrstreifen auf der Fahrbahn über ihre
  Straße, eigenständig erfasste straßenbegleitende Wege über die nächste Straße im Umkreis von etwa
  30&nbsp;m. Wege ohne Straße in der Nähe zählen hier nicht. Auch hier wird je Fahrtrichtung
  gezählt: Ein Zweirichtungsradweg auf nur einer Seite einer Straße mit Gegenverkehr ergibt 50&nbsp;km je 100&nbsp;km,
  solange er in OpenStreetMap nicht mit <code>oneway=no</code> erfasst ist; 100 heißt
  Radinfrastruktur für beide Fahrtrichtungen. Die Karte und die Rangliste verwenden
  immer den Wert über alle Straßen; der Wert der Hauptverkehrsstraßen steht als Zusatzangabe in der
  Detailkarte und im Datenblatt. Die eigene Zählung aus den Einstellungen gilt nur für den Hauptwert.</p>
  <p>Die Zuständigkeit (Baulastträger) wird aus der Straßennummer abgeleitet: B → Bund,
  L/S/St → Land, K oder Kreiskürzel (z.&nbsp;B. „RO&nbsp;35“) → Landkreis, ohne Nummer → Gemeinde.
  Das ist eine Näherung: Ortsdurchfahrten von Bundes- und Landesstraßen liegen in größeren Städten
  meist in der Baulast der Stadt, und fehlende Nummern in OpenStreetMap landen bei der Gemeinde.</p>

  ${peerSection}

  <h2 id="zeit">Veränderung über die Zeit</h2>
  <p>Mit jeder Datenaktualisierung wird ein Stand aller Gebiete gespeichert. Sobald ein Stand
  vorliegt, der mindestens zwei Wochen älter ist, zeigt die Detailkarte, wie viel Radinfrastruktur
  seitdem hinzugekommen ist – „neu erfasst oder gebaut“, denn OpenStreetMap unterscheidet nicht
  zwischen einem neuen Radweg und einem, der erst jetzt eingetragen wurde. Verglichen werden nur
  Stände, die nach denselben Regeln gezählt wurden; ändert sich die Zählweise, beginnt die Reihe
  neu. Die Angabe gilt für den Standard-Zählfilter.</p>

  <h2 id="landstrassen">Vielbefahrene Landstraßen</h2>
  <p>Ob eine Landstraße einen eigenen Radweg braucht, hängt nach den <strong>Empfehlungen für
  Radverkehrsanlagen (ERA 2010)</strong> von Verkehrsmenge und Tempo ab. Für regionale Landstraßen
  (Kategorie LS&nbsp;III) gilt ein fahrbahnbegleitender Radweg als <em>sinnvoll</em> ab einem
  durchschnittlichen täglichen Verkehr (DTV) von mehr als 2.500&nbsp;Kfz bei 100&nbsp;km/h bzw. mehr
  als 4.000&nbsp;Kfz bei 70&nbsp;km/h. Die bayerischen Musterblätter Radverkehr (2024) verweisen für
  die Wahl der Führungsform auf die ERA.</p>
  <p>Die Detailkarte zeigt für bayerische Gebiete, wie viele Kilometer der gezählten
  Außerortsabschnitte von Bundes-, Staats- und Kreisstraßen über dieser Schwelle liegen und an wie
  vielen davon Radinfrastruktur verläuft (in bis zu etwa 20&nbsp;m Abstand, alle 50&nbsp;m geprüft).
  Grundlage ist die Straßenverkehrszählung 2021. Das Tempo stammt aus OpenStreetMap, sonst gilt der
  Regelwert 100&nbsp;km/h. Diese Kilometer sind <strong>Straßenkilometer</strong>, nicht je
  Fahrtrichtung gezählt.</p>
  <p><strong>Bundesstraßen in ganz Deutschland:</strong> Damit Gebiete in allen Ländern vergleichbar
  sind, gibt es denselben Wert zusätzlich nur für Bundesstraßen – in Bayern aus den BAYSIS-Abschnitten,
  in den übrigen Ländern aus den <a href="https://www.bast.de/DE/Publikationen/Statistik/Verkehrsdaten/Manuelle-Zaehlung.html">Ergebnissen
  der Bundesanstalt für Straßenwesen</a>. Die BASt nennt je Abschnitt nur die Zählstelle und die
  Länge; der Abschnitt wird daher genähert als die OpenStreetMap-Wege derselben Bundesstraße im Umkreis
  der halben Länge um die Zählstelle. Die Kilometer stammen von der BASt, OpenStreetMap liefert nur
  den Anteil mit Radweg. An Kurven und Kreuzungen kann der genäherte Abschnitt vom echten abweichen.
  Die Karte zeigt beide Quellen; ein Klick auf eine Linie nennt die Quelle.</p>
  <p><strong>Länge und Anteil:</strong> Neben dem Anteil mit Radweg nennt die Detailkarte die
  Kilometer über der Schwelle und ihren Anteil am gesamten Straßennetz des Gebiets (Standard-Zählfilter).
  Beide sind in Straßenkilometern gerechnet: Das Straßennetz, das sonst je Fahrtrichtung zählt, geht
  dafür mit der halben Länge ein.
  Ein Gebiet ohne vielbefahrene Außerortsstrecke hat dabei 0&nbsp;km und 0&nbsp;%, nicht „keine
  Daten“. Der bundesweite Anteil der Bundesstraßen geht als Merkmal in das Erwartungswert-Modell ein.</p>
  <p><strong>Einschränkungen:</strong> Ortsdurchfahrten (hier gelten andere Regeln) und
  Gemeindestraßen sind nicht enthalten, da für sie keine landesweite Zählung vorliegt. Die
  Straßenkategorie (LS&nbsp;II–IV) ist in den Daten nicht angegeben; die Schwelle wird auf alle
  gezählten Bundes-, Staats- und Kreisstraßen angewandt. Ein parallel verlaufender Weg in bis zu
  20&nbsp;m Abstand zählt als vorhanden, auch wenn er nicht durchgehend nutzbar ist.</p>
  <p><strong>Ebene „Verkehrsmenge“:</strong> Auf Wunsch zeigt die Karte alle gezählten Abschnitte
  (außer Autobahnen) unabhängig von der Schwelle, eingefärbt nach Kfz pro Tag – auch
  Ortsdurchfahrten und Abschnitte knapp unter der Schwelle. In Bayern sind zusätzlich grau
  gestrichelt die Straßen mit Straßennummer (Bundes-, Staats- und Kreisstraßen laut OpenStreetMap)
  markiert, für die es keine Zählung 2021 gibt: Ein OpenStreetMap-Weg gilt als nicht gezählt, wenn
  im Umkreis von etwa 60&nbsp;m um seine Mitte kein Zählabschnitt mit derselben Straßennummer liegt.
  Ein Weg, der auf ganzer Länge neben einem Zählabschnitt mit anderer Nummer liegt, gilt als
  gezählt (Straßen, die seit 2021 umgestuft wurden). Die bayerische Straßenbauverwaltung zählt nicht
  alle Kreisstraßen und nicht die Straßen in Baulast größerer Städte; dort ist die Verkehrsmenge in
  diesen Daten unbekannt, nicht gering. Städte und Landkreise können eigene Zählungen haben. Außerhalb Bayerns liegen nur Zählungen für Bundesstraßen vor, deshalb fehlt dort diese
  Markierung. Gezählt wurde 2021, als der Verkehr wegen der Corona-Pandemie teils geringer war als
  üblich.</p>
  <p><strong>Radweg je Verkehrsmenge:</strong> Für Länder, Regierungsbezirke und Landkreise zeigt die
  Detailkarte unter „Mehr Zahlen“, wie viele Kilometer gezählter Straße außerorts in jede Klasse
  der Ebene „Verkehrsmenge“ fallen und welcher Anteil davon einen Radweg daneben hat – in Bayern
  für Bundes-, Staats- und Kreisstraßen, sonst nur für Bundesstraßen. Gezählt werden alle
  Abschnitte der freien Strecke, auch die unter der ERA-Schwelle; Ortsdurchfahrten nicht. Für
  Gemeinden entfällt die Tabelle: wenige Kilometer je Klasse ergeben keinen belastbaren Anteil.
  Bei den höchsten Verkehrsmengen ist der Anteil oft niedriger als in den Klassen darunter; dort
  liegen auch Straßen, auf denen Radverkehr nicht zugelassen ist oder anders geführt wird.</p>

  <h2 id="modell">Strukturelles Erwartungswert-Modell</h2>
  <p>Topografie, Siedlungsdichte und Bundesland hängen deutlich mit dem Radinfra-Wert (km je 100 km Straße) zusammen:
  Eine hügelige Mittelgebirgsgemeinde im ländlichen Hessen hat andere Voraussetzungen als eine flache
  Küstengemeinde in Schleswig-Holstein. Damit Gemeinden unter ähnlichen Bedingungen vergleichbar
  werden, schätzt ein <strong>multivariates Regressionsmodell</strong> für jede Gemeinde einen
  statistischen Erwartungswert. Es beschreibt Zusammenhänge, keine Ursachen. Die Miete kann selbst
  Folge guter Radinfrastruktur sein; ihr Beitrag ist deshalb kein ursächlicher Faktor.</p>
  <p>In der Karte gehören der Erwartungswert, die Karte „Modell-Abweichung“ und die Streudiagramme zu den
  weiteren Auswertungen. Sie lassen sich unter „Einstellungen“ einschalten oder
  <a href="./?experte=1">direkt mit diesem Link öffnen</a>.</p>

  <p><strong>Wichtig: Der Erwartungswert ist ein statistischer Vergleichswert, kein planerisches Ziel.</strong>
  Das Modell beschreibt bestehende Zusammenhänge im bundesweiten Straßennetz – es liefert keine
  Normvorgabe für eine verkehrswendegerechte Infrastruktur. Eine positive Abweichung („über Erwartungswert“)
  bedeutet, dass vor Ort mehr Radinfrastruktur erfasst ist, als bei Gemeinden mit ähnlichen Voraussetzungen
  (Bundesland, Raumtyp, Gelände, Dichte, Bahnanbindung, Miete, Pkw-Dichte, Spielstraßen, vielbefahrene
  Bundesstraßen) im Mittel zu erwarten wäre. Eine Abweichung kann auf lokale
  Entscheidungen zurückgehen, aber ebenso auf Merkmale, die das Modell nicht kennt, oder auf die
  Datenlage in OpenStreetMap.</p>

  <p><strong>Modellgüte &amp; Zählfilter-Varianten:</strong></p>
  <ul>
    <li><strong>Standard-Modell (Gesamtnetz):</strong> <code>n = ${STD_MODEL.n.toLocaleString('de-DE')}</code> Gemeinden einschließlich der kreisfreien Städte, jeweils mit einem Straßennetz ab 5&nbsp;km, gewichtet nach Netzlänge. <strong>R² = ${de(STD_MODEL.r2TotalPct)}&nbsp;%</strong> (In-Sample), 10-fache Kreuzvalidierung, bei der jeweils ganze Landkreise ausgelassen werden: <strong>R²_cv = ${de(STD_MODEL.r2CvPct)}&nbsp;%</strong>. So muss das Modell Orte vorhersagen, deren Nachbarn es nicht kennt; mit zufällig gemischten Gemeinden läge der Wert höher, sagte aber weniger. Residualstandardfehler <strong>SE = ±${de(STD_MODEL.residualStdErrorPct, 2)}&nbsp;km je 100&nbsp;km Straße</strong>. Geschätzt mit der <a href="#fahrtrichtung">wahrscheinlichen Fahrtrichtung</a>; ist sie in den Einstellungen abgeschaltet, greift ein gleich gebautes Modell auf den Richtungen wie eingetragen (R² = ${de(STD_MODEL_AS_TAGGED.r2TotalPct)}&nbsp;%, R²_cv = ${de(STD_MODEL_AS_TAGGED.r2CvPct)}&nbsp;%, SE = ±${de(STD_MODEL_AS_TAGGED.residualStdErrorPct, 2)}&nbsp;km).</li>
    <li><strong>Modell für Hauptverkehrsstraßen:</strong> Werden in den Zähleinstellungen nur Hauptverkehrsstraßen ausgewählt (Bundes-, Land- und Kreisstraßen), greift ein eigenes Modell (<code>n = ${PRIMARY_MODEL.n.toLocaleString('de-DE')}</code>, <strong>R² = ${de(PRIMARY_MODEL.r2TotalPct)}&nbsp;%</strong>, <strong>R²_cv = ${de(PRIMARY_MODEL.r2CvPct)}&nbsp;%</strong>, Basiswert <strong>${de(PRIMARY_MODEL.baselinePct)}&nbsp;km</strong>, <strong>SE = ±${de(PRIMARY_MODEL.residualStdErrorPct)}&nbsp;km</strong>, je 100&nbsp;km Hauptverkehrsstraße). Hangneigung und Dichte hängen hier noch stärker mit dem Anteil zusammen als im Gesamtnetz. Wie in der Karte mit diesem Filter zählt dabei <em>alle</em> Radinfrastruktur je Kilometer Hauptverkehrsstraße – in dichten Städten mit vielen Nebenstraßen-Radwegen liegen Werte und Basiswerte daher über 100.</li>
    <li><strong>Nur vollständige Eingangsdaten:</strong> Geschätzt wird das Modell an Gemeinden, für die alle neun Merkmale vorliegen. Fehlt eines (meist Miete oder Pkw-Dichte bei gemeindefreien Gebieten ohne Einwohner), zeigt die Karte für diese Gemeinde keinen Erwartungswert, statt ihn mit einem Durchschnitt aufzufüllen.</li>
    <li><strong>Untergrenze 0:</strong> Ein lineares Modell kann rechnerisch unter 0 liegen, vor allem für steile, abgelegene Dörfer mit niedrigen Mieten. Dann gilt 0 als Erwartung; die Abweichung ist in diesen Fällen eine Untergrenze und in Karte und CSV (<code>modell_begrenzt</code>) gekennzeichnet.</li>
    <li><strong>Dynamische Anpassung bei freien Zählfiltern:</strong> Werden Straßen- oder Radwegetypen individuell abgewählt (z.&nbsp;B. ohne Autobahnen oder nur bauliche Radwege), passen sich Bundes- und Landesbaselines sowie das Streuband dynamisch an das tatsächliche Niveau des gewählten Filters an, um Verzerrungen durch reine Nenner-Verschiebungen zu verhindern. Das ist eine Näherung: Die übrigen Koeffizienten werden nur proportional mitskaliert, nicht für den gewählten Filter neu geschätzt.</li>
    <li><strong>Modellunsicherheit:</strong> Die Karte färbt die Abweichung stufenlos (grün darüber, rot darunter). Innerhalb der typischen Abweichung (±1 Residualstandardfehler) bleiben die Töne blass, volle Farbe gibt es erst jenseits der doppelten – das sind etwa die äußersten 5&nbsp;%. Grau bedeutet: kein Wert.</li>
    <li><strong>Unsicherheit der Faktoren:</strong> Die Standardfehler der Koeffizienten sind cluster-robust nach Landkreisen geschätzt (${STD_MODEL.clusterCount ?? '–'} Landkreise und kreisfreie Städte), weil benachbarte Gemeinden sich in Kartierung, Verwaltung und Gelände ähneln und ihre Abweichungen nicht unabhängig sind. In der Faktoren-Zerlegung der Detailkarte heißt ein Beitrag nur dann „senkt“ oder „hebt“, wenn er mindestens zwei Standardfehler von null entfernt ist; sonst steht dort grau „kein klarer Effekt“.</li>
    <li><strong>Kreisfreie Städte</strong> sind Gemeinden, in OpenStreetMap aber nur als Kreisgrenze erfasst. Sie werden im Modell wie Gemeinden behandelt und sind in der Schätzung enthalten – ohne sie hätte das Modell keine Großstadt gesehen und deren Erwartungswert deutlich unterschätzt.</li>
    <li><strong>Landkreise und Bezirke:</strong> Das Modell ist auf Gemeindeebene geschätzt. Für größere Gebiete werden die erwarteten Kilometer ihrer Gemeinden addiert und durch deren Straßenkilometer geteilt; die Faktoren-Zerlegung ist entsprechend nach Straßenlänge gewichtet. Verglichen wird mit dem tatsächlichen Anteil des ganzen Gebiets. Weil sich Abweichungen einzelner Gemeinden teilweise ausgleichen, ist das Streuband für jede Ebene eigens bestimmt (nach Straßenlänge gewichtete Wurzel aus der mittleren quadratischen Abweichung aller Gebiete der Ebene – dasselbe Maß wie der Residualstandardfehler der Gemeinden) und damit schmaler als bei Gemeinden. <strong>Für Bundesländer gibt es keinen Wert:</strong> Das Modell enthält für jedes Land einen eigenen Basiswert, deshalb gleichen sich die Abweichungen seiner Gemeinden im Mittel praktisch auf null aus – ein Landeswert wäre nichtssagend.</li>
    <li><strong>Prüfung auf Kartierungslücken:</strong> Gemeinden mit höheren Mieten und höherer Dichte könnten auch gründlicher in OpenStreetMap erfasst sein. Nimmt man die Kartierungstiefe (siehe „Grenzen der Aussagekraft“) testweise ins Modell auf, sinkt der Koeffizient der Miete um gut ein Viertel und der der Dichte um gut ein Zehntel; die übrigen Faktoren bleiben praktisch unverändert. Ein Teil des Mietzusammenhangs geht also auf die Datenlage zurück, der größte Teil nicht. Im Modell der Karte ist die Kartierungstiefe bewusst nicht enthalten: Wo viel kartiert wird, gibt es oft auch eine aktive Radverkehrs-Community – das Modell würde sonst einen Teil echter Unterschiede wegrechnen.</li>
    <li><strong>Weitere geprüfte Merkmale (Stand ${modelFitDateLabel ?? 'der letzten Modellschätzung'}):</strong> Eigentümerquote, Alters- und Baualtersstruktur, Steuereinnahmekraft, Bevölkerungsentwicklung, Pendeldistanz und Pendlerquoten, Haltestellen mit dichtem Takt sowie die Fahrzeiten zu Schule und Supermarkt verbessern die kreuzvalidierte Vorhersage jeweils um höchstens 0,6&nbsp;Prozentpunkte R², sobald der Raumtyp im Modell ist. Sie stehen deshalb nur als Vergleichszahlen in der Detailkarte und in der CSV. Jedes weitere Merkmal macht die Faktoren-Zerlegung schwerer lesbar; die Pendlerquoten fehlen zudem für rund 5&nbsp;% der Gemeinden, die dann keinen Erwartungswert mehr hätten.</li>
  </ul>

  <div class="table-scroll">
  <table class="model-table">
    <thead>
      <tr>
        <th>Einflussfaktor</th>
        <th>Beschreibung / Quelle</th>
        <th class="num">Koeffizient (β ± Standardfehler), km je 100&nbsp;km Straße</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Bundesland-Baselines (α_L)</strong></td>
        <td>Feste Effekte je Bundesland: fassen alles zusammen, was einem Land gemeinsam ist (etwa Förderprogramme, Planungsrichtlinien, Kartierungsaktivität), ohne es aufzuteilen (${landBaselineList()})</td>
        <td class="num">Basis</td>
      </tr>
      <tr>
        <td><strong>Mittlere Straßensteigung</strong></td>
        <td>Mittlere Geländeneigung entlang des Straßennetzes in % (Mapzen/AWS Terrain Tiles)</td>
        <td class="num">${betaSe('roadSlope')} / %</td>
      </tr>
      <tr>
        <td><strong>Mittlere Geländehöhe</strong></td>
        <td>Höhe über Normalnull in Metern (Mapzen/AWS Terrain Tiles)</td>
        <td class="num">${betaSe('elevMean')} / m</td>
      </tr>
      <tr>
        <td><strong>Siedlungsdichte (log10)</strong></td>
        <td>Einwohner je km² Fläche (Destatis), logarithmische Skalierung</td>
        <td class="num">${betaSe('logDens')} / Dekade</td>
      </tr>
      <tr>
        <td><strong>Entfernung zu Bahn &amp; Tram</strong></td>
        <td>Einwohnergewichtete Luftlinie zur nächsten Bahn-, Tram- oder Fährstation in km</td>
        <td class="num">${betaSe('stDist')} / km</td>
      </tr>
      <tr>
        <td><strong>Mietniveau</strong></td>
        <td>Ø Nettokaltmiete in €/m² (Zensus 2022)</td>
        <td class="num">${betaSe('rent')} / (€/m²)</td>
      </tr>
      <tr>
        <td><strong>Pkw-Dichte</strong></td>
        <td>Gemeldete Pkw je 1.000 Einwohner (KBA)</td>
        <td class="num">${betaSe('carsPer1000')} / (Pkw/1k)</td>
      </tr>
      <tr>
        <td><strong>Verkehrsberuhigung</strong></td>
        <td>Anteil verkehrsberuhigter Bereiche (Spielstraßen) am Straßennetz in %. Fahrradstraßen und Fußgängerzonen zählen nicht dazu, weil sie schon im Radinfra-Anteil stecken.</td>
        <td class="num">${betaSe('livingStreetSharePct')} / %-Punkt</td>
      </tr>
      <tr>
        <td><strong>Vielbefahrene Bundesstraßen</strong></td>
        <td>Anteil der Außerorts-Bundesstraßen über der ERA-Schwelle (siehe „Vielbefahrene Landstraßen“) am Straßennetz in % (Straßennetz in Straßenkilometern, siehe oben), bundesweit aus der Straßenverkehrszählung 2021; 0 %, wo es keine gibt. Staats- und Kreisstraßen fehlen, weil sie nur für Bayern vorliegen.</td>
        <td class="num">${betaSe('busyFederalSharePct')} / %-Punkt</td>
      </tr>
      <tr>
        <td><strong>Raumtyp (RegioStaR 7)</strong></td>
        <td>Regionalstatistische Raumtypologie des BMDV: ordnet jede Gemeinde nach Größe und zentraler Funktion und nach der Region um sie herum ein (Stadtregion oder ländliche Region). Erfasst, was die Dichte allein nicht zeigt – etwa ob ein Ort Zentrum für sein Umland ist. Je Typ ein eigener Wert, verglichen mit „ländliche Region, kleinstädtischer, dörflicher Raum“: ${regioStarBetaList()}. Gemeinden, die seit 2020 fusioniert oder umgeschlüsselt wurden, erhalten den Typ ihrer Vorgängergemeinde.</td>
        <td class="num">je Typ</td>
      </tr>
    </tbody>
  </table>
  </div>

  <h2 id="umweg">Umwege per Rad</h2>
  <p>Die Umweg-Karte (aus der Detailkarte einer Gemeinde verlinkt, sofern für ihren Landkreis
  Routing-Daten vorliegen) vergleicht für jeden Ort des Landkreises eine verkehrsarme Radroute zu
  allen anderen Orten mit der schnellsten Radroute oder der üblichen Autostrecke: wie viele Kilometer,
  Höhenmeter bergauf und Minuten sie mehr oder weniger braucht, und woraus beide Routen bestehen. Orte sind die in OpenStreetMap als Stadt, Dorf oder Weiler
  (<code>place=town/village/hamlet</code>) eingetragenen Ortspunkte, jeweils an den nächsten Punkt
  des Rad- bzw. Straßennetzes angebunden (höchstens 400&nbsp;m entfernt).</p>
  <p><strong>Radnetz:</strong> alle Wege, die TILDA als für Räder befahrbar einstuft, mit ihrer
  Radinfrastruktur-Kategorie. Angenommen werden etwa 18&nbsp;km/h, auch auf Radwegen, gemeinsamen
  Geh- und Radwegen und asphaltierten Feldwegen. Langsamer: Feld- und Waldwege ohne Angabe zum Belag
  (15&nbsp;km/h), erfasster unbefestigter Belag oder Pflaster (je nach Belag 50–90&nbsp;% des Tempos),
  verkehrsberuhigte Bereiche (12&nbsp;km/h); geschoben wird auf Gehwegen ohne Freigabe und gegen
  Einbahnstraßen. Jeder Abschnitt
  bekommt eine Belastung zwischen 0 und 1: 0 auf Radwegen, gemeinsamen Geh- und Radwegen,
  Fahrradstraßen, verkehrsberuhigten Bereichen und Wegen ohne Autoverkehr; im Mischverkehr steigt sie
  mit dem Tempolimit (30&nbsp;km/h: 0,1; 50&nbsp;km/h: 0,35; 70&nbsp;km/h: 0,7; ab 100&nbsp;km/h: 1).
  Ohne erfasstes Tempolimit gilt auf Landstraßen 100&nbsp;km/h. Gemeindeverbindungsstraßen
  (<code>highway=unclassified</code>) sind meist wenig befahren und zählen mit 60&nbsp;% dieses Werts. Schutz- und Radfahrstreifen senken die
  Belastung auf 60–80&nbsp;% des Mischverkehrs.</p>
  <p><strong>Regler:</strong> Die Route minimiert Fahrzeit × (1 + Regler × ${STRESS_WEIGHT} × Belastung).
  Ganz links ist das die schnellste erlaubte Radroute; weiter rechts lohnen sich Umwege über ruhigere
  Wege. Ab ${Math.round(CLOSE_FROM_SAFETY * 100)}&nbsp;% werden Abschnitte ab Belastung
  ${String(CLOSED_STRESS).replace('.', ',')} (Mischverkehr ab etwa 70&nbsp;km/h) gar nicht genutzt; ein Ort, der nur
  über solche Straßen erreichbar ist, gilt dann als nicht erreichbar.</p>
  <p><strong>Auto:</strong> Durchschnittstempo aus dem Tempolimit (sonst typischer Wert je Straßenart),
  mit Abschlag für Kreuzungen, Kurven und Ortsdurchfahrten: etwa 35&nbsp;km/h bei 50, 55&nbsp;km/h bei 70,
  75&nbsp;km/h bei 100 und 110&nbsp;km/h auf der Autobahn. Einbahnstraßen und getrennte Richtungsfahrbahnen
  nur in Fahrtrichtung, keine Feld- und Waldwege.
  Gewählt wird die Route mit der kleinsten Summe aus Fahrzeit und ${CAR_SECONDS_PER_KM}&nbsp;Sekunden je
  Kilometer, wie bei üblichen Routenplanern: Eine Autobahnschleife, die viele Kilometer mehr fährt, um
  eine Minute zu sparen, gilt nicht als Autostrecke. Kein Verkehr, keine Ampeln.</p>
  <p><strong>Vergleich mit der schnellsten Radroute (Standard):</strong> Die Radroute wird mit der
  schnellsten Radroute verglichen (Regler ganz links), wahlweise mit dem Auto. Dann zeigen die Zahlen, was das
  Meiden von Verkehr kostet: wie viele Kilometer, Höhenmeter und Minuten eine verkehrsarme Route
  gegenüber der schnellsten mehr braucht. Langsamer ist sie nie, kürzer kann sie sein, etwa über
  einen direkten, aber langsameren Feldweg. Ist ein Ort nur über gesperrte Straßen erreichbar, gilt
  er wie beim Auto-Vergleich als nicht erreichbar.</p>
  <p><strong>Absolut und relativ:</strong> Die Orte lassen sich nach mehr Kilometern, Höhenmetern,
  Minuten oder unbefestigtem Weg einfärben, jeweils absolut oder relativ. Relativ heißt bei
  Kilometern und Minuten: um wie viel Prozent die Radroute länger ist als die Vergleichsroute. Bei
  Höhenmetern und unbefestigtem Weg wäre ein Prozentwert bei kleinen Ausgangswerten (5&nbsp;Hm, 0&nbsp;m
  unbefestigt) nicht aussagekräftig; dort wird je Kilometer Strecke verglichen: Höhenmeter bergauf je km
  und der Anteil unbefestigter Strecke, jeweils Radroute minus Vergleichsroute (Anteil in
  Prozentpunkten). Unbefestigt ist ein in OpenStreetMap erfasster unbefestigter Belag; Wege ohne
  Belagsangabe zählen nicht dazu. Die Autostrecke gilt als befestigt: Das Autonetz kennt keinen Belag
  und keine Feld- und Waldwege.</p>
  <p><strong>Woraus eine Route besteht:</strong> Für jede Route wird die Länge aufgeteilt in
  Radwege und Radstreifen (TILDA-Kategorien mit Radinfrastruktur), Feld- und Wirtschaftswege
  (<code>highway=track</code>), sonstige ruhige Wege und Straßen (Belastung unter 0,2, etwa Tempo-30-Straßen
  und Fußwege mit Radfreigabe), Straßen mit Verkehr (Belastung 0,2 bis unter ${String(CLOSED_STRESS).replace('.', ',')}, etwa Tempo 50, auch
  wenig befahrene Gemeindeverbindungsstraßen) und Straßen mit Tempo 70–100 ohne Radweg (Belastung ab
  ${String(CLOSED_STRESS).replace('.', ',')}, also genau die Abschnitte, die der Regler ab ${Math.round(CLOSE_FROM_SAFETY * 100)}&nbsp;% sperrt). Zusätzlich ausgewiesen: Abschnitte mit in OSM
  erfasstem unbefestigtem Belag (Schotter, Erde, Gras u.&nbsp;Ä.; ohne Angabe gilt ein Weg nicht als
  unbefestigt) und Abschnitte, auf denen geschoben wird. Die Übersicht nennt jeweils den Median über alle
  angezeigten Orte.</p>
  <p><strong>Höhenmeter:</strong> Summe der Anstiege entlang der Route, aus den Mapzen/AWS Terrain
  Tiles (etwa 13&nbsp;m Auflösung) alle 25&nbsp;m abgetastet und leicht geglättet. Die Höhenmeter werden
  berichtet, aber bei der Routenwahl nicht vermieden. „Mehr Höhenmeter“ vergleicht mit dem Anstieg
  der Vergleichsroute. Brücken und Einschnitte können das Höhenmodell um einige Meter verfälschen.</p>
  <p><strong>Einschränkungen:</strong> Ein Ortspunkt ist nicht jede Adresse des Orts; bei großen Orten
  kann die Strecke zum Ortsrand deutlich kürzer sein. Wege außerhalb des Landkreises werden bis etwa
  2,5&nbsp;km jenseits der Grenze berücksichtigt. Die Zeiten sind grobe Schätzungen.</p>

  <h2 id="grenzen">Grenzen der Aussagekraft</h2>
  <div class="caveat">
  ${li([
    `<strong>OpenStreetMap ist nicht überall gleich vollständig.</strong> In gut kartierten Regionen sind sowohl Straßen als auch Radwege genauer erfasst. Wo wenig kartiert ist, kann der Anteil in beide Richtungen verzerrt sein. Als Hinweis zeigt die Detailkarte die <em>Kartierungstiefe</em>: den Anteil der Straßenlänge (ohne Zufahrts-/Service-Wege und Autobahnen), für den Tempolimit, Belag und Beleuchtung erfasst sind – Merkmale, die wie Radwege vor Ort erhoben werden, aber nichts darüber sagen, ob es einen Radweg gibt. Ist sie im Vergleich gering, kann auch Radinfrastruktur fehlen. Auf dem Land ist sie von Natur aus etwas niedriger (unbeleuchtete Landstraßen, Tempo 100 ohne Schild), daher am besten mit ähnlichen Gemeinden vergleichen.`,
    `<strong>Unklar getaggte Radwege:</strong> Manche Wege sind in OpenStreetMap als Radinfrastruktur erkennbar, aber so getaggt, dass sich nicht sagen lässt, um welche Art es sich handelt („Klärung nötig“). Sie zählen im Radinfra.de-Standard mit. Die Karte zeigt je Gebiet, wie groß dieser Anteil ist (Datenlage <em>gut</em> unter 15&nbsp;%, <em>mittel</em> bis 40&nbsp;%, <em>unsicher</em> darüber) und nennt bei <em>mittel</em> und <em>unsicher</em> den Anteil ohne diese Wege. Der wahre Wert liegt dann dazwischen. „Gut“ heißt dabei nur, dass weniger als 15&nbsp;% der erfassten Wege unklar getaggt sind – nicht, dass jeder Weg eine Richtungsangabe hat, und nicht, dass alle Radwege erfasst sind; dafür steht die Kartierungstiefe.`,
    `<strong>Kaum Radinfrastruktur erfasst:</strong> Bei einem Straßennetz ab 20&nbsp;km mit weniger als 0,5&nbsp;km erfasster Radinfrastruktur lässt sich nicht unterscheiden, ob es keine gibt oder ob sie in OpenStreetMap fehlt. Solche Gebiete sind als „kaum erfasst“ markiert.`,
    `<strong>Kleines Straßennetz:</strong> Bei Gemeinden mit sehr wenig erfasstem Straßennetz ist der Prozentwert instabil (wenige Kilometer verschieben ihn stark). Gebiete mit weniger als 5&nbsp;km erfasster Straße bekommen deshalb keinen Rang und fließen weder in die Farbskala noch in Median und Spitzenwert der Vergleiche ein; auf der Karte und in der Detailkarte sind sie weiterhin zu sehen.`,
    `<strong>Momentaufnahme:</strong> Die Karte zeigt den Stand eines Datenabzugs, keine Live-Daten. Neu eingetragene Radwege erscheinen erst mit der nächsten Aktualisierung.`,
    `<strong>Kilometer ≠ Qualität:</strong> Ein Schutzstreifen zählt wie ein baulich getrennter Radweg, solange er nicht über den Filter ausgeschlossen wird.`,
    `<strong>Verwaltungsgrenzen aus OSM</strong> können in Einzelfällen von der amtlichen Abgrenzung abweichen.`,
  ])}
  </div>

  ${downloadSection}

  <h2 id="autor">Wer steht dahinter?</h2>
  ${authorDisclosureHtml(input.projectLead, input.dataDateLabel)}

  <h2 id="version">Version und Zitierweise</h2>
  <p>Die Zahlen hängen von drei Ständen ab, die sich unabhängig voneinander ändern:</p>
  ${li([
    `<strong>Zählversion:</strong> <code>${DISPLAY_COUNTING_VERSION}</code> – wie Längen gemessen werden (siehe Änderungen unten); die Veränderung über die Zeit zählt nach <code>${COUNTING_VERSION}</code>.`,
    `<strong>OpenStreetMap-Daten:</strong> Stand ${input.dataDateLabel}.`,
    `<strong>Erwartungswert-Modell:</strong> ${modelFitDateLabel ? `geschätzt am ${modelFitDateLabel}` : 'Schätzdatum unbekannt'} an den damals aktuellen Daten.`,
  ])}
  <p>Vorgeschlagene Zitierweise:</p>
  <p><code>Radinfra-Vergleich, Zählversion ${DISPLAY_COUNTING_VERSION}, OSM-Daten vom ${input.dataDateLabel}${modelFitDateLabel ? `, Modell vom ${modelFitDateLabel}` : ''}, ${siteUrl}, abgerufen am [Datum].</code></p>
  <p>Die Seite zeigt immer nur den aktuellen Stand; ältere Stände werden nicht vorgehalten. Wer Werte
  zitiert, speichert sich die CSV (Spalte <code>zaehlversion</code>) und notiert das Abrufdatum.</p>
  <h3>Änderungen</h3>
  ${li(
    COUNTING_VERSION_CHANGES.map(
      (c) => `<code>${c.version}</code> (${countingVersionMonth(c.version)}): ${c.text}`,
    ),
  )}

  <h2 id="mitmachen">Fehler gefunden? Mitmachen.</h2>
  <p>Wenn ein Radweg fehlt oder eine Straße falsch erfasst ist, lässt sich das direkt in
  OpenStreetMap korrigieren – die Karte übernimmt die Änderung bei der nächsten Aktualisierung.
  Ein guter Einstieg ist der <a href="https://www.openstreetmap.org/edit">OSM-Editor</a> oder die
  App <a href="https://wiki.openstreetmap.org/wiki/StreetComplete">StreetComplete</a>.</p>

  <footer>
    Radinfra-Vergleich · Daten © OpenStreetMap-Mitwirkende (ODbL) ·
    Aufbereitung auf Basis von <a href="${input.sourceRepoUrl}">tilda-geo</a> ·
    erstellt von ${input.projectLead} ·
    <a href="./impressum.html">Impressum &amp; Datenschutz</a>
  </footer>
</main>
</body>
</html>
`
}
