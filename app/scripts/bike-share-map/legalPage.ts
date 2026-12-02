import { siteIconHeadLinks } from './siteIcon'
import { BFS_SITE_HOST, BFS_SITE_PATH } from './constants'
import { COUNTED_HOST, visitCounterHeadScript } from './visitCounter'

export type LegalPageInput = {
  projectLead: string
  viewerHref: string
}

/**
 * Impressum + Datenschutz next to the viewer (`impressum.html`, linked from both footers).
 * Postal address and email are required by § 5 DDG; an Impressum without them is not valid.
 */
export const LEGAL_CONTACT = {
  address: 'Otterbachstr. 5, 85301 Schweitenkirchen',
  email: 'feiner.politik@outlook.de',
}

/** OSM account the author edits with; linked so every edit can be checked by date. */
export const AUTHOR_OSM_USER = 'LeonhardFeiner'

/**
 * Who is behind the site, stated up front: the author is politically active in one of the
 * compared Gemeinden and edits OpenStreetMap there. Shown in the Impressum and on methodik.html.
 */
export function authorDisclosureHtml(projectLead: string, dataDateLabel?: string): string {
  const osmHistory = `https://www.openstreetmap.org/user/${AUTHOR_OSM_USER}/history`
  return `<p>Der Radinfra-Vergleich ist ein privates, nicht-kommerzielles Projekt von ${projectLead}.
  ${projectLead} ist Kandidat auf der Liste BFS/SPD/Grüne in Schweitenkirchen; das Logo greift
  deren Gestaltung auf. Damit die Zahlen trotzdem nachprüfbar bleiben, werden sie für alle Gemeinden in
  Deutschland automatisch nach derselben Regel aus offenen Daten berechnet; Methodik, Quellen und
  eine CSV mit allen Werten sind öffentlich.</p>
  <p>${projectLead} trägt selbst zu OpenStreetMap bei, auch in Schweitenkirchen (Benutzer
  <a href="${osmHistory}">${AUTHOR_OSM_USER}</a>). Jede dieser Änderungen ist dort mit Datum
  öffentlich einsehbar${dataDateLabel ? `; die Karte zeigt den OSM-Stand vom ${dataDateLabel}` : ''}.</p>`
}

export function legalPageHtml(input: LegalPageInput): string {
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Impressum &amp; Datenschutz – Radinfra-Vergleich</title>
${siteIconHeadLinks()}
${visitCounterHeadScript()}
<meta name="robots" content="noindex,follow" />
<style>
  :root { color-scheme: light; }
  body {
    margin: 0; background: #f6f7f5; color: #1f2421;
    font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  main { max-width: 44rem; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font-size: 1.7rem; line-height: 1.25; margin: 0 0 24px; }
  h2 { font-size: 1.2rem; margin: 34px 0 8px; border-top: 1px solid #e2e4e0; padding-top: 22px; }
  p { margin: 0 0 12px; }
  ul { margin: 0 0 14px; padding-left: 1.3em; }
  li { margin: 3px 0; }
  a { color: #1b6e4b; }
  .back { display: inline-block; margin-bottom: 20px; font-weight: 600; text-decoration: none; }
</style>
</head>
<body>
<main>
  <a class="back" href="${input.viewerHref}">&larr; Zur Karte</a>
  <h1>Impressum &amp; Datenschutz</h1>

  <h2>Impressum</h2>
  <p>Angaben gemäß § 5 DDG; verantwortlich für den Inhalt nach § 18 Abs. 2 MStV:</p>
  <p>${input.projectLead}<br />${LEGAL_CONTACT.address}<br />E-Mail: ${LEGAL_CONTACT.email}</p>
  <h2>Wer steht dahinter?</h2>
  ${authorDisclosureHtml(input.projectLead)}
  <p>Methodik und Quellen stehen auf der Seite
  <a href="./methodik.html">Methodik &amp; Datenquellen</a>.</p>

  <h2>Datenschutz</h2>
  <p>Diese Seite setzt keine Cookies und erkennt Sie bei späteren Besuchen nicht wieder.</p>
  <ul>
    <li><strong>Besucherzählung:</strong> Die Seite ist unter mehreren Adressen erreichbar und zählt
    je nach Adresse unterschiedlich.
    <ul>
      <li>Unter ${BFS_SITE_HOST}${BFS_SITE_PATH} zählt die Seite selbst nicht. Der Hosting-Anbieter
      Hetzner speichert Zugriffe in Server-Logfiles mit gekürzter IP-Adresse und erstellt daraus eine
      zusammengefasste Statistik (AWStats), etwa wie oft welche Seite aufgerufen wurde. Siehe die
      <a href="https://${BFS_SITE_HOST}/datenschutz/">Datenschutzerklärung der BFS-Website</a>.</li>
      <li>Unter ${COUNTED_HOST} zählen wir Seitenaufrufe mit
      <a href="https://www.goatcounter.com/">GoatCounter</a> (Martin Tournoij, Irland; Server bei
      Hetzner in Deutschland und Finnland). Die Seite lädt dafür kein Skript von GoatCounter und liest
      keine Geräteinformationen aus, sondern schickt bei jedem Aufruf eine Anfrage mit der aufgerufenen
      Seite (ohne die gewählte Region) und, wenn Sie von einer anderen Website kommen, deren Adresse.
      Wie bei jedem Abruf übermittelt Ihr Browser dabei IP-Adresse, Browserkennung und
      Spracheinstellung; GoatCounter leitet daraus Browser, Betriebssystem, Sprache und Land ab.
      GoatCounter speichert davon nur zusammengefasste Zahlen, weder die IP-Adresse noch eine Kennung,
      und setzt keine Cookies. Um doppelte Zählungen zu vermeiden, hält GoatCounter IP-Adresse und
      Browserkennung höchstens acht Stunden im Arbeitsspeicher. Siehe die
      <a href="https://www.goatcounter.com/help/privacy">Datenschutzerklärung von GoatCounter</a>.</li>
      <li>Unter allen anderen Adressen wird nicht gezählt.</li>
    </ul></li>
    <li><strong>Hosting:</strong> Unter ${BFS_SITE_HOST}${BFS_SITE_PATH} liegt die Seite auf dem
    Webspace der BFS-Website bei der Hetzner Online GmbH (Gunzenhausen, Deutschland), unter allen
    anderen Adressen bei GitHub Pages (GitHub Inc., USA). Beim Aufruf verarbeitet der jeweilige
    Anbieter technisch notwendige Daten wie die IP-Adresse, siehe die
    <a href="https://www.hetzner.com/de/legal/privacy-policy/">Datenschutzerklärung von Hetzner</a>
    bzw. die <a href="https://docs.github.com/de/site-policy/privacy-policies/github-general-privacy-statement">Datenschutzerklärung von GitHub</a>.</li>
    <li><strong>Hintergrundkarte:</strong> Die Kartenkacheln lädt Ihr Browser je nach gewählter
    Hintergrundkarte direkt von <a href="https://openfreemap.org/">OpenFreeMap</a> (Standard),
    von <a href="https://www.maptiler.com/privacy-policy/">MapTiler</a> (Schweiz), vom <a href="https://wiki.osmfoundation.org/wiki/Privacy_Policy">OpenStreetMap-Kartenserver</a>
    oder von <a href="https://www.openstreetmap.de/datenschutz.html">openstreetmap.de (FOSSGIS e.&nbsp;V.)</a>.
    Dabei werden Ihre IP-Adresse und der Kartenausschnitt an den jeweiligen Anbieter übertragen.
    Linien-Overlays kommen vom Kachelserver von <a href="https://tilda-geo.de">TILDA</a>.</li>
    <li><strong>Mein Standort:</strong> Nur wenn Sie die Funktion antippen, fragt der Browser nach
    Ihrem Standort. Er wird ausschließlich im Browser verwendet, um Ihre Gemeinde zu finden, und
    nicht übertragen.</li>
    <li><strong>Einstellungen:</strong> Die gewählte Schriftgröße wird im lokalen Speicher Ihres
    Browsers abgelegt und verlässt Ihr Gerät nicht.</li>
  </ul>
  <p>Rechtsgrundlage für die Übertragung an die Kartenanbieter ist das berechtigte Interesse an
  einer funktionierenden Kartendarstellung, für die Besucherzählung das berechtigte Interesse zu
  erfahren, wie viele Menschen die Seite nutzen und woher sie kommen (jeweils Art. 6 Abs. 1
  lit. f DSGVO). Sie haben das Recht auf
  Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Beschwerde bei einer
  Datenschutz-Aufsichtsbehörde. Kontakt: ${LEGAL_CONTACT.email}</p>
</main>
</body>
</html>
`
}
