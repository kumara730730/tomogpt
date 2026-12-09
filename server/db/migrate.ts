import { migrate } from './schema.ts'
import { sql } from './client.ts'

await migrate()
console.log('[migrate] done')
await sql.end()
