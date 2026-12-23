import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM, VirtualConsole } from 'jsdom'
import { generateViewerHtml } from './generateViewerHtml'

/**
 * Boots the viewer page in jsdom. The page is generated from the current source
 * (generateViewerHtml), so it can never be a stale build; its bundles and its one big inline
 * script run for real, against the committed data files in output/viewer.
 * Only what a browser provides and jsdom does not is stood in for: MapLibre (no WebGL), fetch
 * from local files, matchMedia, a few DOM gaps.
 *
 * Why: the inline script is a template string, so tsc and lint never see it, and a stray `\n`
 * has left the live site blank twice. Anything that stops the page from booting fails here.
 */

const viewerDir = join(dirname(fileURLToPath(import.meta.url)), 'output', 'viewer')

/**
 * The same-origin bundles a generated page loads, in document order, read from its own
 * <script src> tags (vendored MapLibre is stubbed instead). Deriving them from the page means a
 * script tag dropped from the template breaks the smoke test, as it would break the live page.
 */
export function pageBundles(html: string) {
  return [...html.matchAll(/<script src="\.\/([^"?]+)(?:\?[^"]*)?"><\/script>/g)]
    .map((m) => m[1]!)
    .filter((src) => !src.startsWith('vendor/'))
}

export type ShareCall = { title?: string; text?: string; url?: string; files?: unknown[] }
export type ViewerWindow = Window &
  typeof globalThis & {
    __calls: string[][]
    /** Every URL the page fetched, in order (relative to the viewer folder). */
    __fetches: string[]
    __shares: ShareCall[]
    __clipboard: string[]
    /** The stubbed map instance, to fire map events (e.g. a failing basemap tile) from a test. */
    __map: { fire: (type: string, event?: object) => void }
  }

export type ViewerPage = {
  window: ViewerWindow
  /** Uncaught errors, console.error output and unhandled rejections. Empty on a healthy page. */
  errors: string[]
  /** Camera calls the page made on the (stubbed) map: fitBounds / easeTo / jumpTo / setPadding. */
  cameraCalls: () => string[]
  waitFor: (condition: () => boolean, what: string, timeoutMs?: number) => Promise<void>
  q: <T extends Element = HTMLElement>(selector: string) => T
  qAll: (selector: string) => HTMLElement[]
  close: () => void
}

// A MapLibre stand-in that keeps a real Web Mercator camera, so the page's reveal / fit logic
// runs on real numbers. It records the camera calls on window.__calls.
const MAPLIBRE_STUB = `
(() => {
  const record = (...c) => window.__calls.push(c.map(String));
  function makeMap(opts) {
    const handlers = {};
    const sources = new Map();
    const layers = new Map();
    let padding = { top: 0, bottom: 0, left: 0, right: 0 };
    const cam = { lng: 10, lat: 51, z: 6 };
    const mx = (lng) => (lng + 180) / 360;
    const my = (lat) =>
      (1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2;
    const world = () => 512 * Math.pow(2, cam.z);
    const container = typeof opts.container === 'string' ? document.getElementById(opts.container) : opts.container;
    const size = () => ({ w: window.innerWidth, h: window.innerHeight });
    const origin = () => {
      const { w, h } = size();
      return { x: (padding.left + (w - padding.right)) / 2, y: (padding.top + (h - padding.bottom)) / 2 };
    };
    const canvas = document.createElement('canvas');
    canvas.className = 'maplibregl-canvas';
    container.appendChild(canvas);
    container.classList.add('maplibregl-map');
    const handler = () => ({ enable() {}, disable() {}, isEnabled() { return true; } });
    let idleTimer = null;
    let inIdle = false;
    // Like MapLibre with one basemap tile that never arrives: the style document is ready
    // ('style.load'), but isStyleLoaded() stays false and 'load' / 'idle' never fire.
    const stalled = Boolean(window.__stalledBasemap);
    const scheduleIdle = () => {
      if (stalled || idleTimer || inIdle) return;
      idleTimer = setTimeout(() => {
        idleTimer = null;
        inIdle = true;
        try { base.fire('idle'); } finally { inIdle = false; }
      }, 5);
    };
    const base = {
      on(t, a, b) { const f = b || a; (handlers[t] ||= []).push(f); return this; },
      once(t, a, b) { const f = b || a; const w = (...x) => { this.off(t, w); f(...x); }; return this.on(t, w); },
      off(t, f) { handlers[t] = (handlers[t] || []).filter((h) => h !== f); return this; },
      fire(t, e = {}) {
        for (const h of (handlers[t] || []).slice()) {
          try { h({ type: t, target: proxy, ...e }); } catch (err) { console.error(err); }
        }
      },
      triggerRepaint() { scheduleIdle(); },
      resize() { return proxy; },
      isStyleLoaded() { return !stalled; },
      loaded() { return !stalled; },
      areTilesLoaded() { return !stalled; },
      getSource(id) { return sources.get(id); },
      addSource(id, s) { sources.set(id, { ...s, setData(d) { this.data = d; } }); },
      removeSource(id) { sources.delete(id); },
      getLayer(id) { return layers.get(id); },
      addLayer(l) { layers.set(l.id, l); },
      removeLayer(id) { layers.delete(id); },
      getStyle() { return { layers: [...layers.values()], sources: Object.fromEntries(sources) }; },
      getBounds() { return { getWest: () => 5, getEast: () => 16, getSouth: () => 47, getNorth: () => 55, toArray: () => [[5, 47], [16, 55]], contains: () => true }; },
      getCanvas() { return canvas; },
      getCanvasContainer() { return container; },
      getContainer() { return container; },
      getCenter() { return { lng: cam.lng, lat: cam.lat, toArray() { return [cam.lng, cam.lat]; } }; },
      getZoom() { return cam.z; },
      getBearing() { return 0; },
      getPitch() { return 0; },
      getMinZoom() { return 0; },
      getMaxZoom() { return 22; },
      getPadding() { return padding; },
      setPadding(p) { padding = { ...padding, ...p }; record('setPadding', JSON.stringify(p)); },
      fitBounds(b, o) {
        const p = (o && o.padding) || {};
        const { w, h } = size();
        const aw = w - padding.left - padding.right - (p.left || 0) - (p.right || 0);
        const ah = h - padding.top - padding.bottom - (p.top || 0) - (p.bottom || 0);
        const dx = mx(b[1][0]) - mx(b[0][0]);
        const dy = my(b[0][1]) - my(b[1][1]);
        let z = Math.min(Math.log2(Math.max(aw, 1) / (Math.max(dx, 1e-9) * 512)), Math.log2(Math.max(ah, 1) / (Math.max(dy, 1e-9) * 512)));
        if (o && o.maxZoom != null) z = Math.min(z, o.maxZoom);
        record('fitBounds', 'z' + z.toFixed(2) + (o && o.maxZoom != null ? ' max' + o.maxZoom : ''));
        cam.z = z;
        cam.lng = (b[0][0] + b[1][0]) / 2;
        cam.lat = (b[0][1] + b[1][1]) / 2;
        scheduleIdle();
        return proxy;
      },
      easeTo(o) { record('easeTo'); if (o && o.center) { cam.lng = o.center[0]; cam.lat = o.center[1]; } return proxy; },
      jumpTo(o) {
        record('jumpTo');
        if (o && o.center) { const c = o.center.lng != null ? [o.center.lng, o.center.lat] : o.center; cam.lng = c[0]; cam.lat = c[1]; }
        if (o && o.zoom != null) cam.z = o.zoom;
        scheduleIdle();
        return proxy;
      },
      project(ll) {
        const [lng, lat] = Array.isArray(ll) ? ll : [ll.lng, ll.lat];
        const o = origin();
        return { x: o.x + (mx(lng) - mx(cam.lng)) * world(), y: o.y + (my(lat) - my(cam.lat)) * world() };
      },
      unproject() { return { lng: cam.lng, lat: cam.lat }; },
      queryRenderedFeatures() { return []; },
      querySourceFeatures() { return []; },
      cameraForBounds() { return { center: [cam.lng, cam.lat], zoom: cam.z }; },
      setStyle(style) {
        record('setStyle', style && style.layers && style.layers[0] ? style.layers[0].id : '');
        setTimeout(() => { base.fire('styledata'); base.fire('style.load'); if (!stalled) base.fire('idle'); }, 5);
      },
      hasImage() { return false; },
      scrollZoom: handler(), boxZoom: handler(), dragRotate: handler(), dragPan: handler(), keyboard: handler(),
      doubleClickZoom: handler(), touchZoomRotate: handler(), touchPitch: handler(), cooperativeGestures: handler(),
    };
    const proxy = new Proxy(base, {
      get(t, k) { if (k in t) return typeof t[k] === 'function' ? t[k].bind(proxy) : t[k]; return () => proxy; },
    });
    window.__map = proxy;
    if (stalled) {
      base.style = { _loaded: false };
      setTimeout(() => { base.style._loaded = true; base.fire('styledata'); base.fire('style.load'); }, 5);
    } else {
      setTimeout(() => { base.fire('styledata'); base.fire('style.load'); base.fire('load'); base.fire('idle'); }, 5);
    }
    return proxy;
  }
  function Control() {
    return { onAdd() { const d = document.createElement('div'); d.className = 'maplibregl-ctrl'; return d; }, onRemove() {} };
  }
  window.maplibregl = new Proxy(
    { Map: function (o) { return makeMap(o); }, NavigationControl: Control, AttributionControl: Control, ScaleControl: Control,
      FullscreenControl: Control, GeolocateControl: Control,
      // Keeps the last popup's content (window.__popup) so a test can read what it says.
      Popup: function () {
        const p = { setLngLat: () => p, setDOMContent: (el) => { window.__popup = el; return p; }, addTo: () => p, remove: () => p };
        return new Proxy(p, { get: (t, k) => (k in t ? t[k] : () => p) });
      },
      LngLatBounds: function (a, b) { this.extend = () => this; this.toArray = () => [a, b]; } },
    { get(t, k) { return k in t ? t[k] : function () { return new Proxy({}, { get: () => () => ({}) }); }; } },
  );
})();
`

type BootOptions = {
  /** Phone layout: the (max-width: 768px) media queries match, so the panel is a bottom sheet. */
  phone?: boolean
  /** Desktop below 1200 px: the (max-width: 1199px) queries match, so the card joins the panel. */
  narrowDesktop?: boolean
  /** Whether navigator.share exists (recorded on window.__shares). Default true. */
  nativeShare?: boolean
  /** The position navigator.geolocation reports; without it the browser has no geolocation. */
  geolocation?: { lng: number; lat: number }
  /** Make every Gemeinde polygon file fail with a 404. */
  failGemeindeGeometry?: boolean
  /** Whether a canvas hands out a WebGL context (the page probes before creating the map). Default true. */
  webgl?: boolean
  /** A basemap tile that never arrives: the style is ready, but 'load' and 'idle' never fire. */
  stalledBasemap?: boolean
  /**
   * The release build on Hetzner (www.bfschweitenkirchen.de/radweg/): the same rewrite the
   * workflow's hetzner job applies to index.html, which turns the links to the local pages off.
   */
  mirror?: boolean
  /** Served instead of the file in output/viewer/ at that path (e.g. a data file with test data). */
  serve?: Record<string, string>
}

export async function bootViewer(query = '', options: BootOptions = {}): Promise<ViewerPage> {
  const detourIndex = join(viewerDir, '..', 'detour', 'index.json')
  const detourIds = existsSync(detourIndex)
    ? (
        JSON.parse(readFileSync(detourIndex, 'utf8')) as { landkreise: Array<{ id: string }> }
      ).landkreise.map((l) => l.id)
    : []
  let html = generateViewerHtml('2026-01-01T00:00:00.000Z', '01.01.2026', detourIds)
  if (options.mirror) {
    for (const name of ['viewer-detour', 'viewer-local-pages']) {
      const flag = `<meta name="${name}" content="on" />`
      if (!html.includes(flag)) throw new Error(`${name} meta not found; keep the workflow in sync`)
      html = html.replace(flag, flag.replace('"on"', '"off"'))
    }
  }
  return bootPage(html, pageBundles(html), query, {
    ...options,
    ready: (page) =>
      page.qAll('#ranking-list li').length > 2 ||
      Boolean(page.window.document.getElementById('load-error')?.textContent),
  })
}

/**
 * Boots any generated page of the viewer folder (index.html, umweg.html, …) the same way: the
 * given bundles (built files in output/viewer) first, then the page's largest inline script.
 */
export async function bootPage(
  html: string,
  bundles: readonly string[],
  query = '',
  options: BootOptions & { ready?: (page: ViewerPage) => boolean } = {},
): Promise<ViewerPage> {
  const errors: string[] = []

  const virtualConsole = new VirtualConsole()
  virtualConsole.on('jsdomError', (err) => {
    const message = String((err as Error | undefined)?.message ?? err)
    // jsdom has no canvas / layout engine; those calls only matter to export paths.
    if (!/Not implemented/.test(message)) errors.push(`jsdom: ${message}`)
  })
  virtualConsole.on('error', (...args) =>
    errors.push(`console.error: ${args.map(String).join(' ')}`),
  )

  const dom = new JSDOM(html, {
    url: `http://localhost/${query}`,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole,
  })
  const window = dom.window as ViewerWindow
  window.__calls = []
  window.__fetches = []
  window.__shares = []
  window.__clipboard = []
  ;(window as unknown as { __stalledBasemap?: boolean }).__stalledBasemap = options.stalledBasemap

  const onRejection = (reason: unknown) => errors.push(`unhandled rejection: ${String(reason)}`)
  process.on('unhandledRejection', onRejection)
  window.addEventListener('error', (event) => errors.push(`error: ${event.message}`))

  // --- what jsdom lacks ---------------------------------------------------------------------
  const asWindowArrayBuffer = (buffer: Buffer) => {
    const out = new window.ArrayBuffer(buffer.length)
    new window.Uint8Array(out).set(buffer)
    return out
  }
  const respond = (status: number, body?: Buffer) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(body?.toString('utf8') ?? 'null'),
    arrayBuffer: async () => asWindowArrayBuffer(body ?? Buffer.alloc(0)),
    text: async () => body?.toString('utf8') ?? '',
  })
  const fakeFetch = async (input: unknown, init?: { method?: string }) => {
    const url = new URL(String(input), window.location.href)
    const rel = url.pathname.replace(/^\//, '')
    window.__fetches.push(rel)
    if (options.failGemeindeGeometry && rel.startsWith('gemeinde-geometry/')) return respond(404)
    if (options.serve?.[rel] != null) return respond(200, Buffer.from(options.serve[rel]))
    // Region preview pages are gitignored build output (CI makes them); pretend they exist.
    if (rel.startsWith('r/') && rel.endsWith('.html'))
      return respond(init?.method === 'HEAD' ? 200 : 404)
    const file = join(viewerDir, rel)
    if (!rel || !existsSync(file)) return respond(404)
    return respond(200, readFileSync(file))
  }
  const matchMedia = (query: string) => ({
    matches:
      (Boolean(options.phone) && /max-width:\s*768px/.test(query)) ||
      (Boolean(options.narrowDesktop) && /max-width:\s*1199px/.test(query)),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })
  Object.assign(window, {
    fetch: fakeFetch,
    matchMedia,
    structuredClone,
    TextDecoder,
    TextEncoder,
    print: () => {},
  })
  window.Element.prototype.scrollIntoView = () => {}
  const getContext = window.HTMLCanvasElement.prototype.getContext
  window.HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
    if (/webgl/.test(type)) return options.webgl === false ? null : {}
    return getContext.call(this, type as '2d')
  } as typeof getContext
  window.scrollTo = () => {}
  Object.defineProperty(window.navigator, 'clipboard', {
    value: { writeText: async (text: string) => void window.__clipboard.push(text) },
    configurable: true,
  })
  if (options.geolocation) {
    const { lng, lat } = options.geolocation
    Object.defineProperty(window.navigator, 'geolocation', {
      value: {
        getCurrentPosition: (ok: (position: unknown) => void) =>
          setTimeout(() => ok({ coords: { longitude: lng, latitude: lat } }), 0),
      },
      configurable: true,
    })
  }
  if (options.nativeShare !== false) {
    Object.defineProperty(window.navigator, 'share', {
      value: async (data: ShareCall) => void window.__shares.push(data),
      configurable: true,
    })
    Object.defineProperty(window.navigator, 'canShare', { value: () => true, configurable: true })
  }

  // --- run the page the way a browser would --------------------------------------------------
  window.eval(MAPLIBRE_STUB)
  for (const bundle of bundles) window.eval(readFileSync(join(viewerDir, bundle), 'utf8'))
  const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? '')
  const controller = inlineScripts.sort((a, b) => b.length - a.length)[0]
  if (!controller)
    throw new Error('viewer: no inline controller script found in the generated page')
  // Wrapped in a function: under `bun --bun` (the pre-push hook) jsdom's top-level eval loses the
  // script's function declarations, which a browser — and node — keep.
  window.eval(`(function () {\n${controller}\n})()`)

  const page: ViewerPage = {
    window,
    errors,
    cameraCalls: () => window.__calls.filter((c) => c[0] !== 'setPadding').map((c) => c.join(' ')),
    async waitFor(condition, what, timeoutMs = 20_000) {
      const started = Date.now()
      while (!condition()) {
        if (Date.now() - started > timeoutMs) {
          throw new Error(
            `viewer: timed out waiting for ${what}. Errors so far: ${errors.join(' | ') || 'none'}`,
          )
        }
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
    },
    q: <T extends Element = HTMLElement>(selector: string) => {
      const el = window.document.querySelector<T>(selector)
      if (!el) throw new Error(`viewer: no element for ${selector}`)
      return el
    },
    qAll: (selector) => [...window.document.querySelectorAll<HTMLElement>(selector)],
    close() {
      process.off('unhandledRejection', onRejection)
      window.close()
    },
  }

  const ready = options.ready
  if (ready)
    await page.waitFor(() => ready(page) || errors.length > 0, 'the page to be ready', 60_000)
  return page
}
