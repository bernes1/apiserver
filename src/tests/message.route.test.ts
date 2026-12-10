import { testClient } from 'hono/testing'
import { describe, it, expect } from 'vitest'
import app from '../app.js'
import { MAX_MESSAGE_LENGTH } from '../routes/message.js'

// Matches the defaults in src/app.ts. Vitest does not load .env (the bun CLI does),
// so these credentials are deterministic in CI and locally.
const BASIC_AUTH = 'Basic ' + Buffer.from('admin:admin').toString('base64')

const postJson = (body: unknown) => app.request('/api/message/new', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: BASIC_AUTH },
    body: JSON.stringify(body),
})

const postForm = (fields: Record<string, string>) => {
    const form = new FormData()
    for (const [key, value] of Object.entries(fields)) form.set(key, value)
    return app.request('/api/message/new/form', {
        method: 'POST',
        headers: { authorization: BASIC_AUTH },
        body: form,
    })
}

const readState = async () =>
    await (await app.request('/api/message/json')).json() as { message: string; color: string }

describe('Message routes', () => {
    it('sets the message via POST /api/message/new and reads it back from GET /api/message/json', async () => {
        const postRes = await postJson({ message: 'from test', color: 'blue' })

        expect(postRes.status).toBe(200)
        const postBody = await postRes.json() as { message?: string }
        expect(postBody).toHaveProperty('message')
        expect(postBody.message).toBe('from test')

        const getBody = await readState()
        expect(getBody.message).toBe('from test')
    })

    it('returns the current message as JSON at GET /api/message/json', async () => {
        const res = await app.request('/api/message/json')

        expect(res.status).toBe(200)
        const body = await res.json() as Record<string, unknown>
        expect(body).toHaveProperty('message')
        expect(body).toHaveProperty('color')
    })

    it('stores the color as hex regardless of which write endpoint was used', async () => {
        const jsonRes = await postJson({ message: 'via json', color: 'green' })
        expect(jsonRes.status).toBe(200)
        expect(await jsonRes.json()).toEqual({ message: 'via json', color: '0x37FD12' })
        expect((await readState()).color).toBe('0x37FD12')

        const formRes = await postForm({ message: 'via form', color: 'yellow' })
        expect(formRes.status).toBe(200)
        expect(await formRes.json()).toEqual({ message: 'via form', color: '0xFFD500' })
        expect((await readState()).color).toBe('0xFFD500')
    })

    it('trims the message before storing it', async () => {
        const res = await postJson({ message: '   padded   ', color: 'red' })

        expect(res.status).toBe(200)
        expect((await res.json() as { message: string }).message).toBe('padded')
    })

    it('rejects an unknown color instead of silently falling back to white', async () => {
        const res = await postJson({ message: 'bad color', color: 'purple' })

        expect(res.status).toBe(400)
        const body = await res.json() as { error: string; issues: { field: string }[] }
        expect(body.error).toBe('validation_failed')
        expect(body.issues.map(issue => issue.field)).toContain('color')
    })

    it('rejects a blank message', async () => {
        const res = await postJson({ message: '   ', color: 'red' })

        expect(res.status).toBe(400)
        const body = await res.json() as { error: string; issues: { field: string; message: string }[] }
        expect(body.error).toBe('validation_failed')
        expect(body.issues[0].field).toBe('message')
        expect(body.issues[0].message).toBe('message cannot be empty')
    })

    it('rejects a message over the length cap', async () => {
        const res = await postJson({ message: 'x'.repeat(MAX_MESSAGE_LENGTH + 1), color: 'red' })

        expect(res.status).toBe(400)
        const body = await res.json() as { error: string; issues: { field: string; message: string }[] }
        expect(body.error).toBe('validation_failed')
        expect(body.issues[0].field).toBe('message')
        expect(body.issues[0].message).toBe(`message must be <= ${MAX_MESSAGE_LENGTH} characters`)
    })

    it('accepts a message of exactly the cap, counted after trimming', async () => {
        const res = await postJson({
            message: `${'x'.repeat(MAX_MESSAGE_LENGTH)}   `,
            color: 'red',
        })

        expect(res.status).toBe(200)
        const body = await res.json() as { message: string }
        expect(body.message).toHaveLength(MAX_MESSAGE_LENGTH)
    })

    it('rejects missing fields and a non-object body', async () => {
        for (const body of [{ message: 'no color' }, { color: 'red' }, {}, 'not an object']) {
            const res = await postJson(body)
            expect(res.status).toBe(400)
            expect((await res.json() as { error: string }).error).toBe('validation_failed')
        }
    })

    it('validates form posts the same way', async () => {
        const missing = await postForm({ message: 'only a message' })
        expect(missing.status).toBe(400)

        const blank = await postForm({ message: '', color: 'red' })
        expect(blank.status).toBe(400)

        const badColor = await postForm({ message: 'ok', color: 'fuchsia' })
        expect(badColor.status).toBe(400)
    })

    it('renders the current color by name on the html page', async () => {
        await postJson({ message: 'for the page', color: 'green' })

        const res = await app.request('/api/message/new/html', {
            headers: { authorization: BASIC_AUTH },
        })

        expect(res.status).toBe(200)
        const page = await res.text()
        expect(page).toContain('for the page')
        expect(page).toContain('color: green')
    })

    it('mirrors the length cap on the html input', async () => {
        const res = await app.request('/api/message/new/html', {
            headers: { authorization: BASIC_AUTH },
        })

        expect(res.status).toBe(200)
        // The browser then refuses input the server would reject anyway.
        expect(await res.text()).toContain(`maxlength="${MAX_MESSAGE_LENGTH}"`)
    })

    it('keeps the write endpoints behind basic auth', async () => {
        const res = await app.request('/api/message/new', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: 'no creds', color: 'red' }),
        })

        expect(res.status).toBe(401)
    })
})

describe('Typed client', () => {
    // Auth goes in via `headers`, not `init`: hc spreads `init` last, so using it
    // here would wipe the Content-Type hc sets from `json` and every POST would
    // then fail validation. zValidator also narrows the args to the validated
    // target, so per-call `header:` is not part of the typed args either.
    const client = testClient(app, {}, undefined, {
        headers: { authorization: BASIC_AUTH },
    })

    it('resolves routes through hc<AppType> and infers the validated payload', async () => {
        const postRes = await client.api.message.new.$post({
            json: { message: 'typed client', color: 'white' },
        })

        expect(postRes.status).toBe(200)
        await expect(postRes.json()).resolves.toEqual({ message: 'typed client', color: '0xffffff' })

        const getRes = await client.api.message.json.$get()
        expect(getRes.status).toBe(200)
    })

    it('rejects a bad color at compile time, not just at runtime', async () => {
        // If the schema ever stops flowing into the client type, tsc fails this
        // test with "Unused '@ts-expect-error' directive".
        await client.api.message.new.$post({
            // @ts-expect-error 'purple' is not a valid color
            json: { message: 'typed', color: 'purple' },
        })
        expect(true).toBe(true)
    })
})
