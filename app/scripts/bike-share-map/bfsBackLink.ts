import { BFS_SITE_HOST, BFS_SITE_PATH } from './constants'

/**
 * "Zurück zum BFS": a link back to the BFS site on its copy at www.bfschweitenkirchen.de/radweg/,
 * styled like the pill on the BFS site's own maps (kartenblatt.css in the bfs repo). github.io and
 * local builds don't show it: the head script marks <html data-bfs-site> only on that host, and the
 * CSS shows the link only then. It goes to the BFS page the visitor came from (same origin, outside
 * /radweg/), otherwise to the BFS start page.
 */

/** Early `<head>` script: sets the marker before first paint, so the panel never jumps. */
export function bfsBackLinkHeadScript() {
  return `<script>
    if (location.hostname === ${JSON.stringify(BFS_SITE_HOST)}) document.documentElement.setAttribute('data-bfs-site', '');
  </script>`
}

/** CSS for the viewer's <style>; `desktop`, `phone` and `shortLandscape` are its media queries. */
export function bfsBackLinkCss(media: {
  desktop: string
  phone: string
  shortLandscape: string
  sideSheetWidth: string
}) {
  return `
    .bfs-back { display: none; }
    html[data-bfs-site] .bfs-back {
      display: inline-flex; align-items: center; gap: 6px;
      position: fixed; z-index: 5; top: 12px; left: 12px;
      height: 32px; padding: 0 12px 0 9px;
      border: 1px solid #d5d8dc; border-radius: 999px;
      background: #fff; color: #1c1f23;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.15);
      font: 600 13px/1 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      text-decoration: none; white-space: nowrap;
    }
    html[data-bfs-site] .bfs-back:hover { border-color: #1f5fae; color: #1f5fae; background: #eef3fa; }
    html[data-bfs-site] .bfs-back:focus-visible { outline: 2px solid #1f5fae; outline-offset: 2px; }
    .bfs-back svg { width: 15px; height: 15px; flex: none; }
    @media ${media.desktop} {
      /* The panel moves below the pill, as on the BFS site's maps. */
      html[data-bfs-site] .panel { top: 52px; max-height: calc(100vh - 64px); }
    }
    @media ${media.phone} {
      /* A round twin of the share button, left of it; share and search move one place right. */
      html[data-bfs-site] .bfs-back {
        top: calc(10px + env(safe-area-inset-top, 0px)); left: 10px;
        width: 44px; height: 44px; padding: 0; justify-content: center;
        border: none; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.25);
      }
      html[data-bfs-site] .bfs-back svg { width: 20px; height: 20px; }
      html[data-bfs-site] .bfs-back span { display: none; }
      html[data-bfs-site] #share-fab { left: 62px; }
      html[data-bfs-site] #search-fab { left: 114px; }
      html[data-bfs-site] body[data-sheet="full"] .bfs-back { display: none; }
      @media ${media.shortLandscape} {
        /* Phone held sideways: the open sheet is a panel on the left, the buttons sit beside it. */
        html[data-bfs-site] body:is([data-sheet="half"], [data-sheet="full"]) .bfs-back { display: inline-flex; left: calc(${media.sideSheetWidth} + 10px); }
        html[data-bfs-site] body:is([data-sheet="half"], [data-sheet="full"]) #share-fab { left: calc(${media.sideSheetWidth} + 62px); }
        html[data-bfs-site] body:is([data-sheet="half"], [data-sheet="full"]) #search-fab { left: calc(${media.sideSheetWidth} + 114px); }
      }
    }
    @media print { .bfs-back { display: none !important; } }
`
}

/** The link itself, for the top of <body>, with the referrer check right after it. */
export function bfsBackLinkHtml() {
  return `<a id="bfs-back" class="bfs-back" href="/" aria-label="Zurück zur Website des Bündnis Fortschritt Schweitenkirchen"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 3.5L6 8l4.5 4.5"/></svg><span>Zurück zum BFS</span></a>
    <script>
      (function () {
        try {
          var ref = document.referrer ? new URL(document.referrer) : null;
          if (ref && ref.origin === location.origin && ref.pathname.indexOf(${JSON.stringify(BFS_SITE_PATH)}) !== 0) {
            document.getElementById('bfs-back').href = ref.pathname + ref.search + ref.hash;
          }
        } catch (e) {}
      })();
    </script>`
}
