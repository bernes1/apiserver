import { Hono } from 'hono'
import { basicAuth } from 'hono/basic-auth'
import message from './routes/message.js'
import { resolveCredentials } from './auth.js'

// Resolved once at import time; see src/auth.ts for the precedence.
const { username: authUser, password: authPassword } = resolveCredentials()

// Routes are declared in a chain so they are part of the app's type.
// This is what makes hc<AppType> (and hono/testing) route-type aware.
const app = new Hono()
    .get("/", async (c) => {
        return c.text("Hello World!");
    })
    .use(
        '/api/message/new/*',
        basicAuth({
            username: authUser,
            password: authPassword,
        })
    )
    .route("/api/message", message)

export type AppType = typeof app
export default app
