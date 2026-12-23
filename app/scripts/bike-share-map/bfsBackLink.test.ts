import { runInNewContext } from 'node:vm'
import { describe, expect, test } from 'vitest'
import { bfsBackLinkHeadScript, bfsBackLinkHtml } from './bfsBackLink'
import { BFS_SITE_HOST } from './constants'

const scriptBody = (html: string) => html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'))

/** Runs the head script on a fake host; returns whether it marked <html data-bfs-site>. */
function marks(hostname: string) {
  const attrs: Record<string, string> = {}
  runInNewContext(scriptBody(bfsBackLinkHeadScript()), {
    location: { hostname },
    document: { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } },
  })
  return 'data-bfs-site' in attrs
}

/** Runs the referrer check; returns the link's href afterwards. */
function backHref(referrer: string) {
  const link = { href: '/' }
  runInNewContext(scriptBody(bfsBackLinkHtml()), {
    location: { origin: `https://${BFS_SITE_HOST}` },
    document: { referrer, getElementById: () => link },
    URL,
  })
  return link.href
}

describe('bfsBackLink', () => {
  test('only the BFS host shows the link', () => {
    expect(marks(BFS_SITE_HOST)).toBe(true)
    expect(marks('leonhardfeiner.github.io')).toBe(false)
    expect(marks('localhost')).toBe(false)
  })

  test('goes back to the BFS page the visitor came from, else to the start page', () => {
    expect(backHref(`https://${BFS_SITE_HOST}/themen/?a=1#x`)).toBe('/themen/?a=1#x')
    expect(backHref('')).toBe('/')
    expect(backHref('https://example.org/radwege')).toBe('/')
    expect(backHref(`https://${BFS_SITE_HOST}/radweg/methodik.html`)).toBe('/')
  })

  test('the link has an accessible name and the visible label', () => {
    expect(bfsBackLinkHtml()).toContain('aria-label="Zurück zur Website des Bündnis Fortschritt Schweitenkirchen"')
    expect(bfsBackLinkHtml()).toContain('<span>Zurück zum BFS</span>')
  })
})
