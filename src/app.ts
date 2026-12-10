import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { basicAuth } from 'hono/basic-auth'
import message from './routes/message.js'
import { resolveCredentials } from './auth.js'

const { username: authUser, password: authPassword } = resolveCredentials()

/** Machine readable code per status, for every error that is not a validation failure. */
const HTTP_ERROR_CODES: Record<number, string> = {
    400: 'bad_request',
    401: 'unauthorized',
    403: 'forbidden',
    404: 'not_found',
    405: 'method_not_allowed',
    413: 'payload_too_large',
    429: 'too_many_requests',
    500: 'internal_error',
    501: 'not_implemented',
    502: 'bad_gateway',
    503: 'service_unavailable',
}

/**
 * The single error body every non-2xx here answers with:
 * `{ error: <code>, detail? }`. Validation failures use the same envelope with
 * `error: "validation_failed"` plus an `issues` array (see routes/message.ts).
 */
const errorResponse = (
    status: number,
    options?: { detail?: string; headers?: Headers },
) => {
    const headers = options?.headers ?? new Headers()
    headers.set('content-type', 'application/json; charset=utf-8')

    return new Response(
        JSON.stringify({
            error: HTTP_ERROR_CODES[status] ?? `http_${status}`,
            ...(options?.detail ? { detail: options.detail } : {}),
        }),
        { status, headers },
    )
}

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
    .notFound((c) => errorResponse(404, {
        detail: `no route for ${c.req.method} ${c.req.path}`,
    }))
    .onError((err) => {
        if (err instanceof HTTPException) {
            // basicAuth aborts with a 401 that carries the WWW-Authenticate
            // challenge. The message page has no login form of its own, it
            // relies on the browser's native prompt, so that header has to
            // survive the rewrite to JSON - keep every header of the original
            // response and only replace the body.
            return errorResponse(err.status, {
                detail: err.message || undefined,
                headers: new Headers(err.res?.headers),
            })
        }

        // Anything else is a bug on our side: log it, and tell the client as
        // little as possible.
        console.error(err)
        return errorResponse(500)
    })

export type AppType = typeof app
export default app
