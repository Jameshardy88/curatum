// Shapes shared by the server and the screens.

export const APPS = ['seerr', 'prowlarr', 'sonarr', 'radarr', 'qbittorrent', 'jellyfin'] as const;
export type AppId = (typeof APPS)[number];

export const APP_NAMES: Record<AppId, string> = {
	seerr: 'Seerr',
	prowlarr: 'Prowlarr',
	sonarr: 'Sonarr',
	radarr: 'Radarr',
	qbittorrent: 'qBittorrent',
	jellyfin: 'Jellyfin'
};

export const STEPS = ['Requested', 'Found', 'Downloaded', 'Imported', 'In Jellyfin'] as const;

/** attention: needs a person. moving: happening now. waiting: nothing to do yet. unknown: can't check. */
export type Kind = 'attention' | 'moving' | 'waiting' | 'unknown' | 'ready';
export type ActionId = 'search' | 'another' | 'rescan' | 'import';

export interface State {
	/** Short name for the situation, used to spot changes. */
	code: string;
	kind: Kind;
	/** How many of the five steps are finished. */
	step: number;
	/** Plain English. */
	text: string;
	/** The app's own message, or extra detail such as speed. */
	detail?: string;
	/** Download progress, 0 to 100. */
	progress?: number;
	action?: ActionId;
	/** App to open for a fix that can't be done here. */
	open?: AppId;
	/** Open the app's list of downloads rather than the title's own page. */
	openQueue?: boolean;
}

/** A downloaded file that's about to be moved into the library, shown before anything happens. */
export interface ImportFile {
	name: string;
	size: number;
	/** Which episodes it will be filed as. Empty for films. */
	episodes: string[];
	quality?: string;
	/** The app's own reservations about it. */
	worries: string[];
}

/** What removing a title would get rid of, shown before anything happens. */
export interface Removal {
	/** Films or episodes already in the library. */
	files: number;
	/** Unfinished downloads. */
	downloads: number;
	requests: number;
	/** Whether the finished episodes can be kept, just giving up on the missing ones. */
	canKeep: boolean;
}

export interface Item {
	/** Unique and stable, e.g. "tv:1399:S1E2" or "film:603". */
	key: string;
	label: string;
	season?: number;
	episode?: number;
	/** Sonarr's episode ID or Radarr's film ID. */
	arrId?: number;
	/** The ID linking a Sonarr or Radarr queue entry to its torrent. */
	downloadId?: string;
	state: State;
	since?: string;
}

export interface Title {
	key: string;
	type: 'film' | 'tv';
	name: string;
	year?: number;
	poster?: string;
	/** Wide artwork, shown behind the title. */
	backdrop?: string;
	requestedBy: string[];
	/** When it was requested or added. Used for ordering. */
	addedAt?: string;
	/** Sonarr's series ID or Radarr's film ID. */
	arrId?: number;
	/** The end of this title's address in Sonarr or Radarr. */
	slug?: string;
	/** Whether someone has said a lower picture quality is fine for this one. */
	lowered?: boolean;
	items: Item[];
	state: State;
	since?: string;
	readyCount: number;
}

export interface AppHealth {
	id: AppId;
	status: 'ok' | 'warning' | 'down' | 'unset';
	message?: string;
	warnings: string[];
}

export interface Snapshot {
	at: string;
	titles: Title[];
	health: AppHealth[];
	freeBytes?: number;
}
