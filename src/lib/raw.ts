// The parts of each app's replies that Curatum uses.

export interface QueueRecord {
	id: number;
	title?: string;
	seriesId?: number;
	episodeId?: number;
	seasonNumber?: number;
	movieId?: number;
	status?: string;
	trackedDownloadStatus?: string;
	trackedDownloadState?: string;
	statusMessages?: { title?: string; messages?: string[] }[];
	errorMessage?: string;
	downloadId?: string;
	size?: number;
	sizeleft?: number;
	timeleft?: string;
}

export interface QualityItem {
	/** Set for a group of similar qualities. */
	id?: number;
	name?: string;
	allowed: boolean;
	quality?: { id: number; name: string; resolution?: number; modifier?: string };
	items?: QualityItem[];
}

/** The app's rules on which qualities to accept, worst first. Other settings are passed through untouched. */
export interface QualityProfile {
	id: number;
	name: string;
	items: QualityItem[];
	[other: string]: unknown;
}

/** One that hasn't been saved yet, so it has no ID. */
export interface NewQualityProfile {
	name: string;
	items: QualityItem[];
	id?: undefined;
	[other: string]: unknown;
}

interface Image {
	coverType: string;
	remoteUrl?: string;
}

export interface Series {
	id: number;
	title: string;
	year?: number;
	tvdbId?: number;
	tmdbId?: number;
	imdbId?: string;
	titleSlug?: string;
	qualityProfileId?: number;
	monitored: boolean;
	added?: string;
	nextAiring?: string;
	previousAiring?: string;
	images?: Image[];
	statistics?: { episodeFileCount: number; episodeCount: number };
}

export interface Episode {
	id: number;
	seasonNumber: number;
	episodeNumber: number;
	title?: string;
	airDateUtc?: string;
	hasFile: boolean;
	monitored: boolean;
	episodeFile?: { relativePath?: string };
}

export interface Movie {
	id: number;
	title: string;
	year?: number;
	tmdbId?: number;
	imdbId?: string;
	titleSlug?: string;
	qualityProfileId?: number;
	monitored: boolean;
	hasFile: boolean;
	isAvailable?: boolean;
	added?: string;
	inCinemas?: string;
	digitalRelease?: string;
	physicalRelease?: string;
	images?: Image[];
	movieFile?: { relativePath?: string; dateAdded?: string };
}

/** A file Sonarr or Radarr has found inside a finished download. */
export interface ImportCandidate {
	path: string;
	relativePath?: string;
	name?: string;
	folderName?: string;
	size: number;
	movie?: { id: number; title?: string };
	series?: { id: number; title?: string };
	episodes?: { id: number; seasonNumber: number; episodeNumber: number; hasFile?: boolean }[];
	quality?: { quality?: { name?: string } };
	languages?: unknown[];
	releaseGroup?: string;
	indexerFlags?: number;
	releaseType?: string;
	rejections?: { reason: string }[];
}

export interface SeerrRequest {
	id: number;
	/** 1 pending, 2 approved, 3 declined, 4 failed, 5 completed */
	status: number;
	type: 'movie' | 'tv';
	createdAt?: string;
	/** Seerr's media status: 1 unknown, 2 pending, 3 processing, 4 part available, 5 available, 7 deleted */
	media?: { id?: number; tmdbId?: number; tvdbId?: number | null; status?: number };
	seasons?: { seasonNumber: number }[];
	requestedBy?: { displayName?: string };
}

export interface SeerrDetails {
	name: string;
	year?: number;
	poster?: string;
	backdrop?: string;
}

export interface Torrent {
	hash: string;
	infohash_v1?: string;
	state: string;
	progress: number;
	dlspeed: number;
	num_seeds: number;
}

export interface JellyfinItem {
	Id: string;
	Name?: string;
	ProductionYear?: number;
	ProviderIds?: Record<string, string | undefined>;
	Path?: string;
	LocationType?: string;
	ParentIndexNumber?: number;
	IndexNumber?: number;
	IndexNumberEnd?: number;
}

/** Everything collected in one go. Undefined means that app couldn't be checked. */
export interface Raw {
	requests?: SeerrRequest[];
	/** Names for requests that aren't in Sonarr or Radarr, keyed "movie:603" or "tv:1399". */
	details: Record<string, SeerrDetails>;
	series?: Series[];
	/** Episodes for the shows being tracked, by Sonarr series ID. */
	episodes: Record<number, Episode[]>;
	tvProfiles?: QualityProfile[];
	filmProfiles?: QualityProfile[];
	tvQueue: QueueRecord[];
	movies?: Movie[];
	filmQueue: QueueRecord[];
	torrents?: Torrent[];
	jellyfinFilms?: JellyfinItem[];
	jellyfinShows?: JellyfinItem[];
	/** Jellyfin episodes for the shows being tracked, by Sonarr series ID. */
	jellyfinEpisodes: Record<number, JellyfinItem[]>;
}
