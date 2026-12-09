import { serve } from '@hono/node-server'
import { buildApp } from './app.ts'
import { attachLive, LIVE_MODEL } from './ai/live.ts'
import { CHAT_MODEL } from './ai/chat.ts'
import { migrate } from './db/schema.ts'
import { seedDemo } from './db/seed.ts'

const port = Number(process.env.PORT ?? 8787)

await migrate()
await seedDemo()

const server = serve({ fetch: buildApp().fetch, port, hostname: '0.0.0.0' }, (info) => {
  console.log(`[server] listening on :${info.port} live=${LIVE_MODEL} chat=${CHAT_MODEL}`)
})
attachLive(server)

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => server.close(() => process.exit(0)))
