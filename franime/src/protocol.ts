import { LANGS, SEGMENT_CATEGORIES, SEGMENT_MODES, type Lang, type Segment, type SegmentCategory, type SegmentMode } from './types/db'
import { isInt, isNum, isOneOf, isRecord } from './validation'

export const CHANNEL = 'franime-companion'
export const PROTOCOL_VERSION = 1

export interface PlayerConfig {
	readonly episode: number
	readonly lang: Lang
	readonly segments: readonly Segment[]
	readonly modes: Readonly<Record<SegmentCategory, SegmentMode>>
	readonly autoNext: boolean
	readonly autoSkipFillers: boolean
	readonly countdownSeconds: number
	readonly hasNext: boolean
}

export type ParentMessage =
	| { readonly type: 'PING' }
	| { readonly type: 'CONFIG'; readonly config: PlayerConfig }
	| { readonly type: 'SEEK'; readonly time: number }
	| { readonly type: 'REVIEW'; readonly start: number; readonly end: number }

	export type FrameMessage =
	| { readonly type: 'PONG' }
	| { readonly type: 'TIME'; readonly episode: number; readonly time: number; readonly duration: number; readonly paused: boolean; readonly ended: boolean }
	| { readonly type: 'NEXT'; readonly skipFillers: boolean }
	| { readonly type: 'HIDE'; readonly id: string }
	| { readonly type: 'REVIEWED'; readonly start: number; readonly end: number }

export interface Envelope<T> {
	readonly channel: typeof CHANNEL
	readonly version: typeof PROTOCOL_VERSION
	readonly nonce: string
	readonly message: T
}

export const envelope = <T>(nonce: string, message: T): Envelope<T> => ({ channel: CHANNEL, version: PROTOCOL_VERSION, nonce, message })

export const isEnvelope = (value: unknown): value is Envelope<unknown> =>
	isRecord(value) && value['channel'] === CHANNEL && value['version'] === PROTOCOL_VERSION && typeof value['nonce'] === 'string' && value['nonce'].length >= 8 && value['nonce'].length <= 80 && 'message' in value

const isSegment = (value: unknown): boolean => {
	if (!isRecord(value)) return false
	const end = value['end']
	return (
		typeof value['id'] === 'string' &&
		value['id'].length <= 60 &&
		isOneOf(SEGMENT_CATEGORIES, value['category']) &&
		isNum(value['start']) &&
		(end === null || isNum(end)) &&
		isNum(value['votes']) &&
		(value['source'] === 'community' || value['source'] === 'local' || value['source'] === 'default')
	)
}

export const isPlayerConfig = (value: unknown): value is PlayerConfig => {
	if (!isRecord(value)) return false
	const segments = value['segments']
	const modes = value['modes']
	if (!Array.isArray(segments) || segments.length > 200 || !(segments as unknown[]).every(isSegment)) return false
	if (!isRecord(modes) || !SEGMENT_CATEGORIES.every((category) => isOneOf(SEGMENT_MODES, modes[category]))) return false
	return (
		isInt(value['episode'], 1, 5_000) &&
		isOneOf(LANGS, value['lang']) &&
		['autoNext', 'autoSkipFillers', 'hasNext'].every((key) => typeof value[key] === 'boolean') &&
		isInt(value['countdownSeconds'], 1, 60)
	)
}

export const isParentMessage = (value: unknown): value is ParentMessage => {
	if (!isRecord(value)) return false
	if (value['type'] === 'PING') return true
	if (value['type'] === 'SEEK') return isNum(value['time']) && value['time'] >= 0 && value['time'] <= 86_400
	if (value['type'] === 'REVIEW') return isNum(value['start']) && isNum(value['end']) && value['start'] >= 0 && value['end'] > value['start'] && value['end'] <= 86_400
	return value['type'] === 'CONFIG' && isPlayerConfig(value['config'])
}

export const isFrameMessage = (value: unknown): value is FrameMessage => {
	if (!isRecord(value)) return false
	if (value['type'] === 'PONG') return true
	if (value['type'] === 'NEXT') return typeof value['skipFillers'] === 'boolean'
	if (value['type'] === 'REVIEWED') return isNum(value['start']) && isNum(value['end'])
	if (value['type'] === 'HIDE') return typeof value['id'] === 'string' && value['id'].length <= 60
	return value['type'] === 'TIME' && isInt(value['episode'], 0, 5_000) && isNum(value['time']) && isNum(value['duration']) && typeof value['paused'] === 'boolean' && typeof value['ended'] === 'boolean'
}
