import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findAlbum, importAlbums, parseAlbumImport } from './albumImportService';
import { getAlbumTracks, ITunesAlbum, searchAlbums } from './spotifyService';
import { checkDateAvailability, scheduleAlbum } from './scheduledAlbumService';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('./spotifyService');
vi.mock('./scheduledAlbumService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scheduledAlbumService')>()),
  checkDateAvailability: vi.fn(),
  scheduleAlbum: vi.fn(),
}));

const album = (collectionName: string, artistName: string) =>
  ({ collectionId: collectionName, collectionName, artistName, trackCount: 1 }) as ITunesAlbum;
const entry = { date: '2026-12-28', title: 'Skeletá', artist: 'Ghost' };

describe('albumImportService', () => {
  beforeEach(() => {
    vi.mocked(checkDateAvailability).mockResolvedValue(null);
    vi.mocked(scheduleAlbum).mockResolvedValue({ success: true });
    vi.mocked(getAlbumTracks).mockResolvedValue([
      { trackId: 1, trackName: 'Satanized (Live)', artistName: 'Ghost', trackNumber: 1 },
    ] as Awaited<ReturnType<typeof getAlbumTracks>>);
  });

  it('rejects bad files with a reason', () => {
    expect(() => parseAlbumImport('nope')).toThrow('not valid JSON');
    expect(() => parseAlbumImport('[]')).toThrow('list of albums');
    expect(() => parseAlbumImport(JSON.stringify([{ ...entry, date: '12/28' }]))).toThrow('Album 1');
    expect(() => parseAlbumImport(JSON.stringify([entry, entry]))).toThrow('twice');
  });

  it('matches the right artist and prefers the plain edition', () => {
    const results = [
      album('Skeleta', 'Tribute Band'),
      album('Skeletá (Deluxe)', 'Ghost'),
      album('Skeletá', 'Ghost'),
      album('Skeletá Instrumentals', 'Ghost'),
    ];
    expect(findAlbum(results, entry)).toBe(results[2]);
    expect(findAlbum([results[0], results[3]], entry)).toBeUndefined();
  });

  it('matches remasters and artist names with a title in front', () => {
    const remaster = album('Rumours - 2001 Remaster', 'Fleetwood Mac');
    expect(findAlbum([remaster], { ...entry, title: 'Rumours', artist: 'Fleetwood Mac' })).toBe(remaster);

    const hill = album('The Miseducation of Lauryn Hill', 'Ms. Lauryn Hill');
    expect(
      findAlbum([hill], { ...entry, title: 'The Miseducation of Lauryn Hill', artist: 'Lauryn Hill' })
    ).toBe(hill);
  });

  it('passes popularity on, skips taken days and reports missing albums', async () => {
    vi.mocked(searchAlbums).mockImplementation(async (query) =>
      query.includes('Ghost') ? [album('Skeletá', 'Ghost')] : []
    );
    vi.mocked(checkDateAvailability).mockImplementation(async (date) =>
      date === '2026-12-29' ? ({ album_name: 'Taken' } as never) : null
    );

    const results = await importAlbums(
      [
        { ...entry, tracks: [{ name: 'Satanized', popularity: 90 }] },
        { ...entry, date: '2026-12-29' },
        { date: '2026-12-30', title: 'Missing', artist: 'Nobody' },
      ],
      vi.fn()
    );

    expect(results.map((result) => result.status)).toEqual(['scheduled', 'skipped', 'failed']);
    expect(scheduleAlbum).toHaveBeenCalledTimes(1);
    expect(vi.mocked(scheduleAlbum).mock.calls[0][1][0].popularity).toBe(90);
  });
});
