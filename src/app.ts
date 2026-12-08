import { Hono } from 'hono'
import { basicAuth } from 'hono/basic-auth'
import message from './routes/message.js'

const authUser = process.env.USERNAME || 'admin'
const authPassword = process.env.USER_PASSWORD || 'admin'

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
