import type { Lang, SegmentCategory, SegmentMode } from './types/db'
import { DEFAULT_MODES } from './segments'

export interface Settings {
	readonly showBadges: boolean
	readonly badgeSelect: boolean
	readonly showBanner: boolean
	readonly autoSwitchPlayer: boolean
	readonly preferLocalPlayer: boolean
	readonly modes: Readonly<Record<SegmentCategory, SegmentMode>>
	readonly autoNext: boolean
	readonly autoSkipFillers: boolean
	readonly ttlHours: number
}

export type BooleanSettingKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]

export const DEFAULT_SETTINGS: Settings = {
	showBadges: true,
	badgeSelect: true,
	showBanner: true,
	autoSwitchPlayer: false,
	preferLocalPlayer: false,
	modes: DEFAULT_MODES,
	autoNext: true,
	autoSkipFillers: false,
	ttlHours: 6
}

export type PlayerPrefs = Readonly<Record<Lang, readonly string[]>>

export const DEFAULT_PREFS: PlayerPrefs = { vf: [], vostfr: [] }
