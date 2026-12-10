import { serve } from '@hono/node-server'
import app from './app.js'

// This entrypoint must NOT default-export the Hono app: Bun auto-serves a
// default export that has a .fetch method, which then races @hono/node-server
// for port 3000 and dies with EADDRINUSE. Keep the app in ./app.ts.
serve({
    fetch: app.fetch,
    port: 3000
}, (info) => {
    console.log(`Server is running on http://localhost:${info.port}`)
})
