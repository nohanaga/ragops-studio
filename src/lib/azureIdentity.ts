/**
 * Browser-side helpers for the "Azure sign-in" authentication mode.
 *
 * The credential itself (`DefaultAzureCredential` from `@azure/identity`) lives in
 * the Vite dev server. Search and Blob Storage requests are authenticated by
 * the dev proxy. Only the Azure OpenAI token is fetched here, because those
 * calls go directly from the browser.
 */

import {
  AZURE_IDENTITY_STATUS_PATH,
  AZURE_IDENTITY_TOKEN_PATH,
  type AzureIdentityBrowserScope,
  type AzureIdentityStatus,
} from './azureIdentityShared'

export * from './azureIdentityShared'

/** Re-fetch the token this long before it expires. */
const REFRESH_MARGIN_MS = 2 * 60 * 1000

export const AZURE_IDENTITY_UNAVAILABLE_MESSAGE =
  'Azure sign-in mode requires the dev server (npm run dev) and a *.search.windows.net / *.search.azure.com / *.blob.core.windows.net endpoint. / ' +
  'Azure ログインモードは開発サーバー (npm run dev) と、*.search.windows.net / *.search.azure.com / *.blob.core.windows.net のエンドポイントでのみ使用できます。'

export class AzureIdentityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AzureIdentityError'
  }
}

/** The mode needs the dev server, so it is not offered in production builds. */
export function isAzureIdentitySupported(): boolean {
  return import.meta.env.DEV
}

async function readErrorMessage(res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } }
    if (parsed.error?.message) return parsed.error.message
  } catch {
    // not JSON
  }
  return text.slice(0, 300) || `HTTP ${res.status}`
}

export async function fetchAzureIdentityStatus(signal?: AbortSignal): Promise<AzureIdentityStatus> {
  if (!isAzureIdentitySupported()) return { available: false, error: AZURE_IDENTITY_UNAVAILABLE_MESSAGE }
  try {
    const res = await fetch(AZURE_IDENTITY_STATUS_PATH, { signal })
    if (!res.ok) return { available: false, error: await readErrorMessage(res) }
    return (await res.json()) as AzureIdentityStatus
  } catch (err) {
    if (signal?.aborted) throw err
    return { available: false, error: err instanceof Error ? err.message : String(err) }
  }
}

const tokenCache = new Map<AzureIdentityBrowserScope, { token: string; expiresOnTimestamp: number }>()

/**
 * Returns an access token for a service the browser calls directly.
 * The token is kept in memory only and is never persisted.
 */
export async function getAzureIdentityToken(
  scope: AzureIdentityBrowserScope,
  signal?: AbortSignal,
): Promise<string> {
  if (!isAzureIdentitySupported()) throw new AzureIdentityError(AZURE_IDENTITY_UNAVAILABLE_MESSAGE)

  const cached = tokenCache.get(scope)
  if (cached && cached.expiresOnTimestamp - Date.now() > REFRESH_MARGIN_MS) return cached.token

  let res: Response
  try {
    res = await fetch(`${AZURE_IDENTITY_TOKEN_PATH}?scope=${encodeURIComponent(scope)}`, { signal })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new AzureIdentityError(err instanceof Error ? err.message : String(err))
  }
  if (!res.ok) throw new AzureIdentityError(await readErrorMessage(res))

  const body = (await res.json()) as { token?: string; expiresOnTimestamp?: number }
  if (!body.token) throw new AzureIdentityError('The dev server returned no token.')
  tokenCache.set(scope, { token: body.token, expiresOnTimestamp: body.expiresOnTimestamp ?? 0 })
  return body.token
}

/** Test hook. */
export function clearAzureIdentityTokenCache(): void {
  tokenCache.clear()
}
