import { describe, it, expect } from 'vitest'
import app from '../app.js'

// Matches the defaults in src/app.ts. Vitest does not load .env (the bun CLI does),
// so these credentials are deterministic in CI and locally.
const BASIC_AUTH = 'Basic ' + Buffer.from('admin:admin').toString('base64')

describe('Message routes', () => {
    it('sets the message via POST /api/message/new and reads it back from GET /api/message/json', async () => {
        const payload = { message: 'from test', color: 'blue' }

        const postRes = await app.request('/api/message/new', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                authorization: BASIC_AUTH,
            },
            body: JSON.stringify(payload),
        })

        expect(postRes.status).toBe(200)
        const postBody = await postRes.json() as { message?: string }
        expect(postBody).toHaveProperty('message')
        expect(postBody.message).toBe(payload.message)

        const getRes = await app.request('/api/message/json')
        expect(getRes.status).toBe(200)
        const getBody = await getRes.json() as { message?: string }
        expect(getBody.message).toBe(payload.message)
    })

    it('returns the current message as JSON at GET /api/message/json', async () => {
        const res = await app.request('/api/message/json')

        expect(res.status).toBe(200)
        const body = await res.json() as Record<string, unknown>
        expect(body).toHaveProperty('message')
        expect(body).toHaveProperty('color')
    })
})
