import type { Emote } from '@shared/types'

export type EmoteState = { kind: Emote; at: number; color?: string } | null
