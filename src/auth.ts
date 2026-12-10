/** Basic-auth credentials, resolved once at startup from the environment. */
export type AuthCredentials = {
    username: string
    password: string
}

/**
 * Reads the credentials for the basic-auth gate.
 *
 * Preferred names are `API_USER` / `API_PASSWORD`. `USERNAME` and
 * `USER_PASSWORD` are kept as fallbacks so an already deployed secret keeps
 * working, but `USERNAME` is a trap worth knowing about: it is set by the shell
 * on some platforms (and was the name in the original `.env`, where it never
 * matched), so it is not a name to deploy new secrets against.
 *
 * With neither set - which is the case in the published container, `.env` is
 * excluded by `.dockerignore` - this falls back to admin/admin.
 *
 * Takes the env bag as an argument so it can be tested without touching `.env`
 * (vitest does not load it, the bun CLI does).
 */
export const resolveCredentials = (
    env: Record<string, string | undefined> = process.env,
): AuthCredentials => ({
    username: env.API_USER || env.USERNAME || 'admin',
    password: env.API_PASSWORD || env.USER_PASSWORD || 'admin',
})
