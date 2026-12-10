import { describe, it, expect } from 'vitest'
import app from '../app.js'

describe('Root', () => {
    it('greets at GET /', async () => {
        const res = await app.request('/')

        expect(res.status).toBe(200)
        expect(await res.text()).toBe('Hello World!')
    })
})
