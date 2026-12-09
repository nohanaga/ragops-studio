/**
 * Vite dev-server integration for the "Azure sign-in" authentication mode.
 *
 * Credentials come from `DefaultAzureCredential` in `@azure/identity`, the same
 * chain the Azure SDKs use (environment, workload identity, managed identity,
 * Azure CLI / `az login`, Azure PowerShell, Azure Developer CLI, ...).
 * Set `AZURE_TOKEN_CREDENTIALS=dev` to restrict it to developer tools.
 *
 * - `/api-proxy` (see vite.config.ts) attaches Search / Blob Storage tokens on
 *   the server side, so those tokens never reach the browser.
 * - `/local-api/azure-identity/*` exposes the sign-in status and a token for
 *   Azure OpenAI, which the browser calls directly.
 *
 * Everything here is development-only and reachable from loopback only.
 *
 * @see https://learn.microsoft.com/azure/developer/javascript/sdk/authentication/credential-chains
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

import type { AccessToken, TokenCredential } from '@azure/identity'
import type { Plugin } from 'vite'

import {
  AZURE_IDENTITY_SCOPES,
  AZURE_IDENTITY_STATUS_PATH,
  AZURE_IDENTITY_TOKEN_PATH,
  type AzureIdentityBrowserScope,
  type AzureIdentityStatus,
  type AzureIdentitySummary,
} from '../../src/lib/azureIdentityShared'

const MOUNT_PATH = '/local-api/azure-identity'
const REFRESH_MARGIN_MS = 5 * 60 * 1000
const MAX_ERROR_LENGTH = 600
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])

const BROWSER_SCOPES: Record<AzureIdentityBrowserScope, string> = {
  cognitiveservices: AZURE_IDENTITY_SCOPES.cognitiveservices,
}

const SCOPES_BY_HOST_SUFFIX: ReadonlyArray<readonly [string, string]> = [
  ['.search.windows.net', AZURE_IDENTITY_SCOPES.search],
  ['.search.azure.com', AZURE_IDENTITY_SCOPES.search],
  ['.blob.core.windows.net', AZURE_IDENTITY_SCOPES.storage],
]

/** Maps an upstream host (as allowed by the dev proxy) to the token scope it needs. */
export function resolveAzureScopeForHost(hostname: string): string | null {
  const host = hostname.toLowerCase()
  const match = SCOPES_BY_HOST_SUFFIX.find(([suffix]) => host.endsWith(suffix))
  return match ? match[1] : null
}

/**
 * Accepts only requests that come from this machine and from this dev server's
 * own pages. Guards against LAN access (`vite --host`), DNS rebinding and
 * cross-site requests, because these endpoints hand out or use credentials.
 */
export function isTrustedLocalRequest(req: Pick<IncomingMessage, 'headers' | 'socket'>): boolean {
  if (!LOOPBACK_ADDRESSES.has(req.socket.remoteAddress ?? '')) return false

  const hostHeader = String(req.headers.host ?? '')
  try {
    if (!LOOPBACK_HOSTNAMES.has(new URL(`http://${hostHeader}`).hostname)) return false
  } catch {
    return false
  }

  const origin = req.headers.origin
  if (origin) {
    try {
      if (new URL(origin).host !== hostHeader) return false
    } catch {
      return false
    }
  }

  const fetchSite = req.headers['sec-fetch-site']
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return false

  return true
}

/** Reads display-only claims from an access token. The signature is not verified. */
export function decodeIdentityClaims(token: string): AzureIdentitySummary {
  const payload = token.split('.')[1]
  if (!payload) return {}
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>
    const text = (key: string): string | undefined => {
      const value = claims[key]
      return typeof value === 'string' && value ? value : undefined
    }
    return {
      name: text('name'),
      username: text('upn') ?? text('preferred_username') ?? text('unique_name'),
      tenantId: text('tid'),
      objectId: text('oid'),
      identityType: text('idtyp'),
      appId: text('appid') ?? text('azp'),
    }
  } catch {
    return {}
  }
}

/** Keeps credential-chain errors readable and bounded; they never contain tokens. */
export function formatAzureIdentityError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  const compact = message.replace(/\s+/g, ' ').trim()
  return compact.length > MAX_ERROR_LENGTH ? `${compact.slice(0, MAX_ERROR_LENGTH)}...` : compact
}

let credentialPromise: Promise<TokenCredential> | undefined
const tokenCache = new Map<string, AccessToken>()
const inFlight = new Map<string, Promise<AccessToken>>()

function getCredential(): Promise<TokenCredential> {
  // Loaded lazily so `vite build` and the tests do not need the Azure SDK.
  credentialPromise ??= import('@azure/identity')
    .then(({ DefaultAzureCredential }) => new DefaultAzureCredential())
    .catch((error: unknown) => {
      credentialPromise = undefined
      throw error
    })
  return credentialPromise
}

/**
 * Returns an access token for the scope, reusing a cached one until it is
 * close to expiry. A single credential instance is shared so the Azure SDK
 * can cache as well.
 */
export async function getAzureAccessToken(scope: string): Promise<AccessToken> {
  const cached = tokenCache.get(scope)
  if (cached && cached.expiresOnTimestamp - Date.now() > REFRESH_MARGIN_MS) return cached

  const pending = inFlight.get(scope)
  if (pending) return pending

  const request = (async () => {
    const credential = await getCredential()
    const token = await credential.getToken(scope)
    if (!token?.token) throw new Error(`No access token was returned for ${scope}.`)
    tokenCache.set(scope, token)
    return token
  })().finally(() => {
    inFlight.delete(scope)
  })
  inFlight.set(scope, request)
  return request
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

function isBrowserScope(value: string): value is AzureIdentityBrowserScope {
  return Object.prototype.hasOwnProperty.call(BROWSER_SCOPES, value)
}

export function azureIdentityPlugin(): Plugin {
  return {
    name: 'azure-identity',
    configureServer(server) {
      server.middlewares.use(MOUNT_PATH, async (req, res) => {
        if (!isTrustedLocalRequest(req)) {
          sendJson(res, 403, { error: { message: 'Forbidden: Azure sign-in endpoints accept local requests only.' } })
          return
        }
        if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
          sendJson(res, 405, { error: { message: 'Method not allowed' } })
          return
        }

        const url = new URL(req.url ?? '/', 'http://localhost')
        const path = `${MOUNT_PATH}${url.pathname === '/' ? '' : url.pathname}`

        if (path === AZURE_IDENTITY_STATUS_PATH) {
          try {
            const token = await getAzureAccessToken(AZURE_IDENTITY_SCOPES.search)
            const status: AzureIdentityStatus = {
              available: true,
              identity: decodeIdentityClaims(token.token),
              expiresOnTimestamp: token.expiresOnTimestamp,
            }
            sendJson(res, 200, status)
          } catch (error) {
            const status: AzureIdentityStatus = { available: false, error: formatAzureIdentityError(error) }
            sendJson(res, 200, status)
          }
          return
        }

        if (path === AZURE_IDENTITY_TOKEN_PATH) {
          const scopeName = url.searchParams.get('scope') ?? ''
          if (!isBrowserScope(scopeName)) {
            sendJson(res, 400, { error: { message: `Unsupported scope. Allowed: ${Object.keys(BROWSER_SCOPES).join(', ')}` } })
            return
          }
          try {
            const token = await getAzureAccessToken(BROWSER_SCOPES[scopeName])
            sendJson(res, 200, { token: token.token, expiresOnTimestamp: token.expiresOnTimestamp })
          } catch (error) {
            sendJson(res, 401, { error: { code: 'azure_identity_unavailable', message: formatAzureIdentityError(error) } })
          }
          return
        }

        sendJson(res, 404, { error: { message: 'Not found' } })
      })
    },
  }
}
