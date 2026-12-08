import { describe, it, expect, vi, afterEach } from 'vitest'
import { resolveCredentials } from '../auth.js'

// The env bag is passed in explicitly, so these never read .env (vitest does not
// load it, the bun CLI does) and never depend on what the host shell exports.
describe('resolveCredentials', () => {
    it('prefers API_USER / API_PASSWORD', () => {
        expect(resolveCredentials({
            API_USER: 'api-user',
            API_PASSWORD: 'api-pass',
            USERNAME: 'legacy-user',
            USER_PASSWORD: 'legacy-pass',
        })).toEqual({ username: 'api-user', password: 'api-pass' })
    })

    it('falls back to USERNAME / USER_PASSWORD for an already deployed secret', () => {
        expect(resolveCredentials({ USERNAME: 'legacy-user', USER_PASSWORD: 'legacy-pass' }))
            .toEqual({ username: 'legacy-user', password: 'legacy-pass' })
    })

    it('mixes the two names rather than requiring a pair', () => {
        expect(resolveCredentials({ API_USER: 'api-user', USER_PASSWORD: 'legacy-pass' }))
            .toEqual({ username: 'api-user', password: 'legacy-pass' })
    })

    it('falls back to admin/admin when nothing is set', () => {
        expect(resolveCredentials({})).toEqual({ username: 'admin', password: 'admin' })
    })

    it('treats an empty value as unset, so VAR= still gets the default', () => {
        expect(resolveCredentials({ API_USER: '', USERNAME: 'legacy-user' }))
            .toEqual({ username: 'legacy-user', password: 'admin' })
    })
})

describe('basic auth with injected env', () => {
    afterEach(() => {
        vi.unstubAllEnvs()
        vi.resetModules()
    })

    // src/app.ts resolves the credentials at import time, so the app has to be
    // re-imported after stubbing to see them.
    const loadApp = async () => (await import('../app.js')).default

    it('accepts the injected username and password', async () => {
        vi.stubEnv('API_USER', 'deployed-user')
        vi.stubEnv('API_PASSWORD', 'deployed-pass')
        const app = await loadApp()

        const res = await app.request('/api/message/new/html', {
            headers: {
                authorization: 'Basic ' + Buffer.from('deployed-user:deployed-pass').toString('base64'),
            },
        })

        expect(res.status).toBe(200)
    })

    it('rejects the default credentials once env is injected', async () => {
        vi.stubEnv('API_USER', 'deployed-user')
        vi.stubEnv('API_PASSWORD', 'deployed-pass')
        const app = await loadApp()

        const res = await app.request('/api/message/new/html', {
            headers: {
                authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64'),
            },
        })

        expect(res.status).toBe(401)
    })

    it('still honours USERNAME, which is what the old .env set', async () => {
        vi.stubEnv('API_USER', undefined)
        vi.stubEnv('API_PASSWORD', undefined)
        vi.stubEnv('USERNAME', 'env-user')
        vi.stubEnv('USER_PASSWORD', 'env-pass')
        const app = await loadApp()

        const accepted = await app.request('/api/message/new/html', {
            headers: {
                authorization: 'Basic ' + Buffer.from('env-user:env-pass').toString('base64'),
            },
        })
        expect(accepted.status).toBe(200)
    })

    it('falls back to admin/admin with no env at all, as the container does', async () => {
        for (const key of ['API_USER', 'API_PASSWORD', 'USERNAME', 'USER_PASSWORD']) {
            vi.stubEnv(key, undefined)
        }
        const app = await loadApp()

        const res = await app.request('/api/message/new/html', {
            headers: {
                authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64'),
            },
        })

        expect(res.status).toBe(200)
    })
})
