import postgres from 'postgres'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set')

// Neon pooled connections run through PgBouncer, which does not support prepared statements.
export const sql = postgres(url, { max: 5, prepare: false, idle_timeout: 20, onnotice: () => {} })
