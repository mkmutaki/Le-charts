// Looks up track lists and artwork on iTunes for every album in lineup.mjs. Saves
// data/albums.json for the practice run and data/live-schedule.json, the same
// calendar in the format the admin page imports.
// Usage: node simulation/fetch-albums.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { LINEUP } from './lineup.mjs';

const OUT = new URL('./data/albums.json', import.meta.url);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const norm = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function itunes(path) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await fetch(`https://itunes.apple.com/${path}`);
    if (response.ok) return (await response.json()).results;
    await sleep(15000 * (attempt + 1)); // iTunes allows about 20 calls a minute
  }
  throw new Error(`iTunes kept refusing ${path}`);
}

function pick(results, { title, artist }) {
  const wanted = norm(title);
  const by = norm(artist);
  const credits = (name) => [name, ...name.split(/,|&/)].map(norm);
  return results
    .filter((r) => r.collectionType === 'Album')
    .filter((r) => r.trackCount >= 5)
    .filter((r) => norm(r.collectionName).startsWith(wanted))
    .filter((r) => credits(r.artistName).includes(by))
    .filter((r) => !/instrumental|piano|sped up|slowed|remix(?!ed)|live|acoustic|karaoke/i.test(r.collectionName))
    .sort(
      (a, b) =>
        (a.collectionExplicitness === 'cleaned') - (b.collectionExplicitness === 'cleaned') ||
        a.collectionName.length - b.collectionName.length
    )[0];
}

// Search leaves some big albums out, so fall back to the artist's own albums.
async function albumsByArtist(artist) {
  const artists = await itunes(
    `search?term=${encodeURIComponent(artist)}&entity=musicArtist&limit=5&country=US`
  );
  const found = artists.find((a) => norm(a.artistName) === norm(artist));
  if (!found) return [];
  await sleep(3000);
  return itunes(`lookup?id=${found.artistId}&entity=album&limit=200&country=US`);
}

const save = (albums) => writeFileSync(OUT, `${JSON.stringify(albums, null, 1)}\n`);
const saved = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const done = new Map(saved.map((a) => [`${a.title}|${a.artist}`, a]));
const albums = [];
const missing = [];

for (const album of LINEUP) {
  const known = done.get(`${album.title}|${album.artist}`);
  if (known) {
    albums.push({ ...known, ...album });
    continue;
  }
  const term = encodeURIComponent(`${album.title} ${album.artist}`);
  let match = pick(await itunes(`search?term=${term}&entity=album&limit=25&country=US`), album);
  await sleep(3000);
  if (!match) {
    match = pick(await albumsByArtist(album.artist), album);
    await sleep(3000);
  }
  if (!match) {
    missing.push(album);
    console.log('MISSING', album.title, '-', album.artist);
    continue;
  }
  albums.push({
    ...album,
    itunesId: String(match.collectionId),
    name: match.collectionName,
    artistName: match.artistName,
    releaseDate: match.releaseDate.slice(0, 10),
    artworkUrl: match.artworkUrl100.replace('100x100bb', '600x600bb'),
  });
  save(albums); // so a stopped run can pick up where it left off
}

const needTracks = albums.filter((a) => !a.tracks);
for (let i = 0; i < needTracks.length; i += 5) {
  const batch = needTracks.slice(i, i + 5);
  const ids = batch.map((a) => a.itunesId).join(',');
  const rows = await itunes(`lookup?id=${ids}&entity=song&limit=200&country=US`);
  await sleep(3000);
  for (const album of batch) {
    album.tracks = rows
      .filter((r) => r.wrapperType === 'track' && String(r.collectionId) === album.itunesId)
      .sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber)
      .map((r, index) => ({
        itunesId: String(r.trackId),
        name: r.trackName,
        artist: r.artistName,
        number: index + 1,
        durationMs: r.trackTimeMillis ?? null,
        previewUrl: r.previewUrl ?? null,
        url: r.trackViewUrl ?? null,
      }));
  }
}

// Looking up an artist lists their songs most popular first. That order becomes
// the popularity hint that starter likes use.
const needPopularity = albums.filter((a) => a.tracks[0]?.popularity === undefined);
for (let i = 0; i < needPopularity.length; i += 5) {
  const batch = needPopularity.slice(i, i + 5);
  const collections = await itunes(`lookup?id=${batch.map((a) => a.itunesId).join(',')}&country=US`);
  await sleep(3000);
  const artistIds = new Map(collections.map((c) => [String(c.collectionId), c.artistId]));
  const ids = [...new Set(artistIds.values())].join(',');
  const songs = await itunes(`lookup?id=${ids}&entity=song&limit=200&country=US`);
  await sleep(3000);
  for (const album of batch) {
    const names = new Set(album.tracks.map((track) => norm(track.name)));
    const places = new Map();
    for (const song of songs) {
      if (song.wrapperType !== 'track' || song.artistId !== artistIds.get(album.itunesId)) continue;
      const name = norm(song.trackName);
      if (names.has(name) && !places.has(name)) places.set(name, places.size);
    }
    for (const track of album.tracks) {
      const place = places.get(norm(track.name));
      track.popularity = place === undefined ? 20 : Math.max(20, 100 - place * 5);
    }
  }
  save(albums);
}

// Soundtracks have no artist page to read, so use the order songs are found in.
for (const album of albums.filter((a) => a.tracks.every((track) => track.popularity === 20))) {
  const term = encodeURIComponent(album.title);
  const songs = await itunes(`search?term=${term}&entity=song&limit=200&country=US`);
  await sleep(3000);
  const found = songs.filter((song) => String(song.collectionId) === album.itunesId);
  for (const track of album.tracks) {
    const place = found.findIndex((song) => String(song.trackId) === track.itunesId);
    track.popularity = place === -1 ? 20 : Math.max(20, 100 - place * 5);
  }
}

save(albums);
writeFileSync(
  new URL('./data/live-schedule.json', import.meta.url),
  `${JSON.stringify(
    albums.map(({ date, title, artist, tracks }) => ({
      date,
      title,
      artist,
      tracks: tracks.map(({ name, popularity }) => ({ name, popularity })),
    })),
    null,
    1
  )}\n`
);
console.log(`${albums.length} saved, ${missing.length} missing, ${albums.filter((a) => !a.tracks?.length).length} without tracks`);
