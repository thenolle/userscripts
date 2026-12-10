export const LANGS = ['vf', 'vostfr'] as const
export type Lang = (typeof LANGS)[number]

export const EPISODE_TYPES = ['filler', 'mixed', 'anime_canon', 'manga_canon'] as const
export type EpisodeType = (typeof EPISODE_TYPES)[number]

export const WINDOW_KINDS = ['recap', 'intro', 'outro'] as const
export type WindowKind = (typeof WINDOW_KINDS)[number]

export const QUALITIES = ['1080p', '720p', '480p', '360p', 'unknown'] as const
export type Quality = (typeof QUALITIES)[number]

export const SUBMISSION_TYPES = ['timestamps', 'filler', 'best_player', 'segment', 'segment_vote'] as const

export const SEGMENT_CATEGORIES = ['recap', 'intro', 'outro', 'preview', 'eyecatch', 'post_credits'] as const
export type SegmentCategory = (typeof SEGMENT_CATEGORIES)[number]

export const SEGMENT_MODES = ['auto', 'manual', 'seekbar', 'off'] as const
export type SegmentMode = (typeof SEGMENT_MODES)[number]

export const SEGMENT_LIMITS: Readonly<Record<SegmentCategory, { min: number; max: number }>> = {
	recap: { min: 5, max: 300 },
	intro: { min: 10, max: 200 },
	outro: { min: 10, max: 360 },
	preview: { min: 5, max: 120 },
	eyecatch: { min: 3, max: 30 },
	post_credits: { min: 5, max: 240 }
}

export interface Segment {
	readonly id: string
	readonly category: SegmentCategory
	readonly start: number
	readonly end: number | null
	readonly votes: number
	readonly source: 'community' | 'local' | 'default'
}

export interface TimeWindow {
	readonly start: number
	readonly end: number | null
}

export type WindowSet = Readonly<Record<WindowKind, TimeWindow | null>>

export type WindowOverrides = Readonly<Partial<Record<WindowKind, TimeWindow | null>>>

export interface PlayerRank {
	readonly host: string
	readonly rank: number
	readonly quality: string
	readonly note: string
}

export interface AnimeData {
	readonly animeId: number
	readonly title: string
	readonly episodeCount: number
	readonly updatedAt: string
	readonly defaultType: EpisodeType
	readonly types: ReadonlyMap<number, EpisodeType>
	readonly defaults: WindowSet
	readonly overrides: ReadonlyMap<number, WindowOverrides>
	readonly segments: ReadonlyMap<string, readonly Segment[]>
	readonly players: Readonly<Record<Lang, readonly PlayerRank[]>>
}

export interface SubmissionBase {
	readonly schema_version: 1
	readonly anime_id: number
	readonly title: string
	readonly episode: number
	readonly source_url?: string
	readonly slug?: string
	readonly episode_count?: number
}

export interface TimestampsSubmission extends SubmissionBase {
	readonly type: 'timestamps'
	readonly data: Partial<Record<WindowKind, { start: number; end: number }>>
}

export interface FillerSubmission extends SubmissionBase {
	readonly type: 'filler'
	readonly data: { type: EpisodeType }
}

export interface PlayerSubmission extends SubmissionBase {
	readonly type: 'best_player'
	readonly lang: Lang
	readonly data: { host: string; quality: Quality; note?: string }
}

export interface SegmentSubmission extends SubmissionBase {
	readonly type: 'segment'
	readonly data: { id: string; category: SegmentCategory; start: number; end: number; duration?: number }
}

export interface SegmentVoteSubmission extends SubmissionBase {
	readonly type: 'segment_vote'
	readonly data: { segment_id: string; vote: 1 | -1; reason?: string }
}

export type Submission = TimestampsSubmission | FillerSubmission | PlayerSubmission | SegmentSubmission | SegmentVoteSubmission
