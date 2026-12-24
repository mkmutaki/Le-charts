import { getAlbumTracks, ITunesAlbum, searchAlbums } from './spotifyService';
import {
  checkDateAvailability,
  convertAlbumToScheduleData,
  convertTracksToScheduleData,
  scheduleAlbum,
} from './scheduledAlbumService';

export interface AlbumImportEntry {
  date: string;
  title: string;
  artist: string;
  /** Optional 0 to 100 hints that starter likes use. */
  tracks?: { name: string; popularity: number }[];
}

export interface AlbumImportResult {
  entry: AlbumImportEntry;
  status: 'scheduled' | 'skipped' | 'failed';
  message?: string;
}

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[([].*?[)\]]/g, ' ') // "(feat. ...)" and "[Deluxe]"
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Editions are often named "Album - 2011 Remaster".
const normalizeTitle = (title: string) =>
  normalize(title.split(' - ')[0]) || title.toLowerCase();

// "Ms. Lauryn Hill" and "Lauryn Hill" are the same artist.
const normalizeArtist = (artist: string) => normalize(artist).replace(/^(ms|the) /, '');

/** Reads an import file, or throws an error that names the first bad entry. */
export function parseAlbumImport(json: string): AlbumImportEntry[] {
  let entries: unknown;
  try {
    entries = JSON.parse(json);
  } catch {
    throw new Error('This file is not valid JSON');
  }

  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('The file needs a list of albums');
  }

  const dates = new Set<string>();
  entries.forEach((entry, index) => {
    const isValid =
      typeof entry?.title === 'string' &&
      typeof entry?.artist === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(entry?.date) &&
      !Number.isNaN(Date.parse(entry.date));
    if (!isValid) {
      throw new Error(`Album ${index + 1} needs a title, an artist and a date like 2026-12-28`);
    }
    if (dates.has(entry.date)) throw new Error(`${entry.date} is in the file twice`);
    dates.add(entry.date);
  });

  return entries as AlbumImportEntry[];
}

export function findAlbum(
  results: ITunesAlbum[],
  { title, artist }: AlbumImportEntry
): ITunesAlbum | undefined {
  const wantedTitle = normalizeTitle(title);
  const wantedArtist = normalizeArtist(artist);

  return results
    .filter((album) => normalizeTitle(album.collectionName) === wantedTitle)
    .filter((album) =>
      [album.artistName, ...album.artistName.split(', ')].some((name) => normalizeArtist(name) === wantedArtist)
    )
    .sort((a, b) => a.collectionName.length - b.collectionName.length)[0];
}

async function importAlbum(entry: AlbumImportEntry): Promise<AlbumImportResult> {
  const taken = await checkDateAvailability(entry.date);
  if (taken) {
    return { entry, status: 'skipped', message: `${taken.album_name} is already on this day` };
  }

  const album = findAlbum(await searchAlbums(`${entry.title} ${entry.artist}`), entry);
  if (!album) return { entry, status: 'failed', message: 'Not found on Spotify' };

  const popularity = new Map(
    (entry.tracks ?? []).map((track) => [normalize(track.name), track.popularity])
  );
  const tracks = convertTracksToScheduleData(await getAlbumTracks(album.collectionId)).map(
    (track) => ({ ...track, popularity: popularity.get(normalize(track.trackName)) })
  );

  const result = await scheduleAlbum(convertAlbumToScheduleData(album), tracks, entry.date);
  return result.success
    ? { entry, status: 'scheduled' }
    : { entry, status: 'failed', message: result.error };
}

/** Schedules albums one at a time. Days that already have an album are left alone. */
export async function importAlbums(
  entries: AlbumImportEntry[],
  onProgress: (done: number) => void
): Promise<AlbumImportResult[]> {
  const results: AlbumImportResult[] = [];
  for (const entry of entries) {
    try {
      results.push(await importAlbum(entry));
    } catch (error) {
      results.push({
        entry,
        status: 'failed',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
    onProgress(results.length);
  }
  return results;
}
