/**
 * Resolves the upstream URL of a request that the dev proxy forwards: the path and query of the request on the origin
 * that `x-ais-proxy-target` named and the allow-list accepted.
 *
 * A request path such as `//capture.example/collect` (or `/\capture.example/collect`, because the URL parser treats a
 * backslash like a slash) is a network-path reference, so resolving it against the validated origin would select
 * another host. The proxy attaches credentials by the validated host, so it must refuse such a path.
 * Returns undefined when the resolved URL is not on the validated origin.
 */
export function resolveProxyUpstream(requestUrl: string, target: URL): URL | undefined {
  try {
    const upstream = new URL(requestUrl || '/', target.origin)
    return upstream.origin === target.origin ? upstream : undefined
  } catch {
    return undefined
  }
}
