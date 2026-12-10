import { describe, it, expect } from 'vitest'
import app from '../app.js'

// Matches the defaults in src/app.ts (see src/tests/auth.test.ts for the
// credentials themselves). Every error assertion here goes through the JSON
// envelope, so the content-type check is part of the contract.
const BASIC_AUTH = 'Basic ' + Buffer.from('admin:admin').toString('base64')

const expectError = async (res: Response, status: number, error: string) => {
    expect(res.status).toBe(status)
    expect(res.headers.get('content-type')).toContain('application/json')
    const body = await res.json() as { error: string; detail?: string }
    expect(body.error).toBe(error)
    return body
}

describe('Error contract', () => {
    it('answers a malformed JSON body with a JSON 400, not plain text', async () => {
        const res = await app.request('/api/message/new', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: BASIC_AUTH },
            body: '{"message": "broken", ',
        })

        const body = await expectError(res, 400, 'bad_request')
        expect(body.detail).toBe('Malformed JSON in request body')
    })

    it('answers an unknown route with a JSON 404', async () => {
        const res = await app.request('/api/message/nope')

        const body = await expectError(res, 404, 'not_found')
        expect(body.detail).toContain('/api/message/nope')
    })

    it('answers a known prefix with an unknown tail the same way', async () => {
        const res = await app.request('/api/definitely/not/here', { method: 'DELETE' })

        const body = await expectError(res, 404, 'not_found')
        expect(body.detail).toContain('DELETE')
    })

    it('answers missing credentials with a JSON 401 and keeps the auth challenge', async () => {
        const res = await app.request('/api/message/new', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: 'no creds', color: 'red' }),
        })

        await expectError(res, 401, 'unauthorized')
        // The html page has no login form; it depends on the browser prompting,
        // which only happens while this header is present.
        expect(res.headers.get('www-authenticate')).toMatch(/^Basic realm=/)
    })

    it('answers wrong credentials with the same 401 shape', async () => {
        const res = await app.request('/api/message/new/html', {
            headers: {
                authorization: 'Basic ' + Buffer.from('admin:not-the-password').toString('base64'),
            },
        })

        await expectError(res, 401, 'unauthorized')
        expect(res.headers.get('www-authenticate')).toMatch(/^Basic realm=/)
    })

    it('still serves the unauthenticated routes as plain text', async () => {
        const res = await app.request('/')

        expect(res.status).toBe(200)
        expect(res.headers.get('content-type')).toContain('text/plain')
        expect(await res.text()).toBe('Hello World!')
    })
})
