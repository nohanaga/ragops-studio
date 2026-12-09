/**
 * Constants shared by the browser code and the Vite dev-server plugin that
 * implement the "Azure sign-in" authentication mode (DefaultAzureCredential).
 *
 * Keep this file free of browser-only and Node-only APIs so that it can be
 * imported from both `vite.config.ts` and `src/**`.
 */

/** Request header that asks the dev proxy to attach a Microsoft Entra ID token. */
export const AZURE_IDENTITY_PROXY_HEADER = 'x-ais-auth'
export const AZURE_IDENTITY_PROXY_HEADER_VALUE = 'azure-identity'

/**
 * Placeholder used where the app would otherwise hold a raw token
 * (`x-ms-query-source-authorization`, Blob bearer token). The dev proxy
 * replaces it with a real token on the server side.
 */
export const AZURE_IDENTITY_PLACEHOLDER = 'azure-identity'

export const AZURE_IDENTITY_STATUS_PATH = '/local-api/azure-identity/status'
export const AZURE_IDENTITY_TOKEN_PATH = '/local-api/azure-identity/token'

/**
 * Token scopes by service. Only `cognitiveservices` may be returned to the
 * browser (Azure OpenAI is called directly from the browser). Search and Blob
 * Storage tokens are attached by the dev proxy and never leave the server.
 */
export const AZURE_IDENTITY_SCOPES = {
  search: 'https://search.azure.com/.default',
  storage: 'https://storage.azure.com/.default',
  cognitiveservices: 'https://cognitiveservices.azure.com/.default',
} as const

export type AzureIdentityScopeName = keyof typeof AZURE_IDENTITY_SCOPES

/** Scopes the browser is allowed to request through the token endpoint. */
export type AzureIdentityBrowserScope = 'cognitiveservices'

export interface AzureIdentitySummary {
  name?: string
  username?: string
  tenantId?: string
  objectId?: string
  identityType?: string
  appId?: string
}

export interface AzureIdentityStatus {
  available: boolean
  identity?: AzureIdentitySummary
  /** Expiry of the probe token (epoch milliseconds). */
  expiresOnTimestamp?: number
  error?: string
}
