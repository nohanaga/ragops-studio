/**
 * Shows whether the dev server can sign in to Azure with DefaultAzureCredential.
 *
 * Rendered next to every "Azure sign-in" authentication option so the user can
 * see who is signed in and when the token expires, without ever seeing a token.
 */

import { useEffect, useState } from 'react'
import { fetchAzureIdentityStatus, isAzureIdentitySupported, type AzureIdentityStatus } from '../lib/azureIdentity'
import type { TranslationKey } from '../lib/translations'

export interface AzureIdentityStatusNoticeProps {
  t: (key: TranslationKey) => string
  /** Translation key describing the roles the signed-in account needs. */
  rolesKey: TranslationKey
  /** The feature needs a user token (not a service principal / managed identity). */
  requireUser?: boolean
}

const fill = (template: string, values: Record<string, string>) =>
  Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, value), template)

export function AzureIdentityStatusNotice({ t, rolesKey, requireUser = false }: AzureIdentityStatusNoticeProps) {
  const [status, setStatus] = useState<AzureIdentityStatus | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const supported = isAzureIdentitySupported()

  useEffect(() => {
    if (!supported) return
    const controller = new AbortController()
    fetchAzureIdentityStatus(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setStatus(next)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [supported, reloadKey])

  function recheck() {
    setStatus(null)
    setReloadKey((key) => key + 1)
  }

  const hint = (
    <div className="field__hint">
      <div>{t('azureIdentityDesc')}</div>
      <div>{t(rolesKey)}</div>
    </div>
  )

  if (!supported) {
    return (
      <div className="field--full">
        {hint}
        <div className="notice notice--warning" role="status">{t('azureIdentityDevOnly')}</div>
      </div>
    )
  }

  if (!status) {
    return (
      <div className="field--full">
        {hint}
        <div className="notice notice--info" role="status">{t('azureIdentityChecking')}</div>
      </div>
    )
  }

  if (!status.available) {
    return (
      <div className="field--full">
        {hint}
        <div className="notice notice--error" role="alert">
          <div>{t('azureIdentityUnavailable')}</div>
          {status.error && <div className="notice__meta">{status.error}</div>}
          <div className="notice__actions">
            <button type="button" className="btn" onClick={recheck}>
              <i className="bi bi-arrow-repeat icon--mr6" />{t('azureIdentityRecheck')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const identity = status.identity
  const account = identity?.username ?? identity?.name ?? identity?.appId ?? '-'
  const expires = status.expiresOnTimestamp ? new Date(status.expiresOnTimestamp).toLocaleString() : '-'
  const notUser = requireUser && identity?.identityType !== undefined && identity.identityType !== 'user'

  return (
    <div className="field--full">
      {hint}
      <div className="notice notice--success" role="status">
        <div>{fill(t('azureIdentitySignedIn'), { account, tenant: identity?.tenantId ?? '-', expires })}</div>
        <div className="notice__actions">
          <button type="button" className="btn" onClick={recheck}>
            <i className="bi bi-arrow-repeat icon--mr6" />{t('azureIdentityRecheck')}
          </button>
        </div>
      </div>
      {notUser && <div className="notice notice--warning" role="status">{t('azureIdentityUserRequired')}</div>}
    </div>
  )
}
