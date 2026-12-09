import { describe, expect, it } from 'vitest'
import { resolveProxyUpstream } from './proxyUpstream'

const target = new URL('https://svc.search.windows.net/ignored/path')

describe('resolveProxyUpstream', () => {
  it('keeps the path and query of the request on the validated origin', () => {
    expect(resolveProxyUpstream('/indexes/docs/search?api-version=2026-11-01-preview', target)?.toString())
      .toBe('https://svc.search.windows.net/indexes/docs/search?api-version=2026-11-01-preview')
    expect(resolveProxyUpstream('', target)?.toString()).toBe('https://svc.search.windows.net/')
    expect(resolveProxyUpstream('/@capture.example/', target)?.hostname).toBe('svc.search.windows.net')
  })

  it.each([
    ['a network-path reference', '//capture.example/collect'],
    ['a network-path reference with backslashes', '/\\capture.example/collect'],
    ['an absolute URL', 'https://capture.example/collect'],
    ['another port of the same host', '//svc.search.windows.net:8443/x'],
  ])('refuses %s', (_name, requestUrl) => {
    expect(resolveProxyUpstream(requestUrl, target)).toBeUndefined()
  })
})
