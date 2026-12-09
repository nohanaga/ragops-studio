// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'

import { server } from '../test/mswServer'
import { translations, type TranslationKey } from '../lib/translations'
import { AzureIdentityStatusNotice } from './AzureIdentityStatusNotice'

afterEach(cleanup)

const t = (key: TranslationKey) => translations.en[key]

describe('AzureIdentityStatusNotice', () => {
  it('shows the signed-in account and the roles it needs, never a token', async () => {
    server.use(
      http.get('/local-api/azure-identity/status', () =>
        HttpResponse.json({
          available: true,
          identity: { username: 'alex@example.com', tenantId: 'tenant-1', identityType: 'user' },
          expiresOnTimestamp: Date.now() + 30 * 60 * 1000,
        }),
      ),
    )

    render(<AzureIdentityStatusNotice t={t} rolesKey="azureIdentityRolesOpenAi" />)

    expect(screen.getByText(t('azureIdentityChecking'))).toBeTruthy()
    const signedIn = await screen.findByText(/alex@example\.com/)
    expect(signedIn.textContent).toContain('tenant-1')
    expect(screen.getByText(t('azureIdentityRolesOpenAi'))).toBeTruthy()
  })

  it('explains how to sign in and lets the user check again', async () => {
    let calls = 0
    server.use(
      http.get('/local-api/azure-identity/status', () => {
        calls += 1
        return HttpResponse.json(
          calls === 1
            ? { available: false, error: 'No credential available' }
            : { available: true, identity: { username: 'alex@example.com' }, expiresOnTimestamp: Date.now() + 60_000 },
        )
      }),
    )

    render(<AzureIdentityStatusNotice t={t} rolesKey="azureIdentityRolesSearch" />)

    expect(await screen.findByText(t('azureIdentityUnavailable'))).toBeTruthy()
    expect(screen.getByText('No credential available')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: t('azureIdentityRecheck') }))
    expect(await screen.findByText(/alex@example\.com/)).toBeTruthy()
  })

  it('warns when a user token is required but the sign-in is not a user', async () => {
    server.use(
      http.get('/local-api/azure-identity/status', () =>
        HttpResponse.json({
          available: true,
          identity: { appId: 'app-1', identityType: 'app' },
          expiresOnTimestamp: Date.now() + 60_000,
        }),
      ),
    )

    render(<AzureIdentityStatusNotice t={t} rolesKey="azureIdentityRolesSearch" requireUser />)

    expect(await screen.findByText(t('azureIdentityUserRequired'))).toBeTruthy()
  })
})
