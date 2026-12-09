import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { Context, Next } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { sql } from './db/client.ts'
import { createPet } from './pet/store.ts'

export const COOKIE = 'kb_session'
const SESSION_DAYS = 30
const secure = process.env.NODE_ENV === 'production'

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/

export function checkCredentials(body: unknown): { username: string; password: string } | string {
  if (!body || typeof body !== 'object') return 'Send a username and password.'
  const { username, password } = body as Record<string, unknown>
  if (typeof username !== 'string' || typeof password !== 'string') return 'Send a username and password.'
  const u = username.trim().toLowerCase()
  if (!USERNAME_RE.test(u)) return 'Username must be 3 to 20 characters: lowercase letters, numbers or _.'
  if (password.length < 6 || password.length > 72) return 'Password must be 6 to 72 characters.'
  return { username: u, password }
}

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10)
const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

export async function createUser(username: string, password: string): Promise<{ id: number; username: string } | null> {
  const hash = await bcrypt.hash(password, 10)
  const rows = await sql<{ id: number; username: string }[]>`
    insert into users (username, password_hash) values (${username}, ${hash})
    on conflict (username) do nothing returning id, username`
  if (!rows[0]) return null
  await createPet(rows[0].id)
  return rows[0]
}

export async function verifyUser(username: string, password: string) {
  const [u] = await sql<{ id: number; username: string; password_hash: string }[]>`
    select id, username, password_hash from users where username = ${username}`
  // Compare against a dummy hash when the user doesn't exist so timing doesn't leak which names exist.
  const ok = await bcrypt.compare(password, u?.password_hash ?? DUMMY_HASH)
  return u && ok ? { id: u.id, username: u.username } : null
}

export async function startSession(c: Context, userId: number) {
  const token = randomBytes(32).toString('base64url')
  await sql`insert into sessions (token_hash, user_id, expires_at) values (${hashToken(token)}, ${userId}, now() + ${SESSION_DAYS + ' days'}::interval)`
  setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Lax', secure, path: '/', maxAge: SESSION_DAYS * 86400 })
}

export async function endSession(c: Context) {
  const token = getCookie(c, COOKIE)
  if (token) await sql`delete from sessions where token_hash = ${hashToken(token)}`
  deleteCookie(c, COOKIE, { path: '/' })
}

export async function userFromToken(token: string | undefined): Promise<{ id: number; username: string } | null> {
  if (!token || token.length > 100) return null
  const [row] = await sql<{ id: number; username: string }[]>`
    select u.id, u.username from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now()`
  return row ?? null
}

export function tokenFromCookieHeader(header: string | undefined): string | undefined {
  if (!header) return undefined
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === COOKIE) return decodeURIComponent(v.join('='))
  }
  return undefined
}

export type AuthEnv = { Variables: { user: { id: number; username: string } } }

export async function requireUser(c: Context<AuthEnv>, next: Next) {
  const user = await userFromToken(getCookie(c, COOKIE))
  if (!user) return c.json({ error: 'Please log in.' }, 401)
  c.set('user', user)
  await next()
}

// Small in-memory limiter for login/signup. Good enough for one instance.
const hits = new Map<string, { n: number; reset: number }>()
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const h = hits.get(key)
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs })
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k)
    return true
  }
  h.n++
  return h.n <= max
}
