import 'server-only'
import { env } from './env'
import type { LiveConfig } from './live'

export const liveConfig = (queueId: string): LiveConfig => ({ url: env.realtimeUrl, key: env.publishableKey, topic: `queue:${queueId}` })
