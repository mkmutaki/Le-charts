// Plays 100 days of Le-charts on a local practice database, using the same
// ranking function the live app runs. Needs a local PostgreSQL superuser
// connection, plus the postgrest and deno programs.
//
//   PRACTICE_PG=postgres://postgres@localhost:5432 node simulation/run.mjs
//   ... --serve   keeps the practice API running afterwards, for viewing the app
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import pg from 'pg';
import { START } from './lineup.mjs';

const DAYS = 100;
const DB = 'lecharts_practice';
const PORTS = { api: 54321, rest: 54322, resolver: 8000 };
const JWT_SECRET = 'practice-only-secret-at-least-32-characters';

const server = new URL(process.env.PRACTICE_PG ?? 'postgres://postgres@localhost:5432');
if (!['localhost', '127.0.0.1'].includes(server.hostname)) {
  throw new Error('The practice run only works on a database on this computer');
}
const databaseUrl = new URL(`/${DB}`, server).toString();

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const addDays = (date, days) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const weekday = (date) => new Date(date).getUTCDay();

// Repeatable random numbers (mulberry32), so visitors behave the same each run.
let seed = 20261228;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function token(role) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ role })}`;
  return `${body}.${createHmac('sha256', JWT_SECRET).update(body).digest('base64url')}`;
}

async function createDatabase() {
  const admin = new pg.Client({ connectionString: new URL('/postgres', server).toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${DB}`);
  await admin.end();

  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  await db.query(read('./practice-schema.sql'));
  // Reuse the app's own functions instead of keeping a second copy of them.
  const scheduling = read('../supabase/migrations/20260202000000_add_scheduled_albums.sql');
  await db.query(scheduling.slice(scheduling.indexOf('-- Function to get album for a specific date')));
  await db.query(read('../src/lib/stores/rpc-functions.sql'));
  await db.query(read('../supabase/migrations/20261223000000_weekly_albums_and_starter_likes.sql'));
  await db.query(read('../supabase/migrations/20261224000000_fix_starter_like_admin_policies.sql'));
  await db.query('UPDATE starter_like_settings SET enabled = true');
  return db;
}

async function scheduleAlbums(db, albums) {
  for (const album of albums) {
    const { rows } = await db.query(
      `INSERT INTO scheduled_albums
         (spotify_album_id, album_name, artist_name, artwork_url, track_count, scheduled_date)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [`itunes:${album.itunesId}`, album.name, album.artistName, album.artworkUrl, album.tracks.length, album.date]
    );
    await db.query(
      `INSERT INTO scheduled_album_tracks
         (scheduled_album_id, spotify_track_id, track_name, artist_name, track_number,
          duration_ms, artwork_url, preview_url, popularity)
       SELECT $1, 'itunes:' || t."itunesId", t.name, t.artist, t.number, t."durationMs", $2, t."previewUrl", t.popularity
       FROM jsonb_to_recordset($3) AS t(
         "itunesId" TEXT, name TEXT, artist TEXT, number INT, "durationMs" INT, "previewUrl" TEXT, popularity INT)`,
      [rows[0].id, album.artworkUrl, JSON.stringify(album.tracks)]
    );
  }
  return new Map(albums.map((album) => [album.date, album]));
}

function startApi() {
  const env = { ...process.env };
  const children = [
    spawn(process.env.POSTGREST ?? 'postgrest', [], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        ...env,
        PGRST_DB_URI: databaseUrl,
        PGRST_DB_SCHEMAS: 'public',
        PGRST_DB_ANON_ROLE: 'anon',
        PGRST_DB_MAX_ROWS: '1000', // Supabase's default limit
        PGRST_JWT_SECRET: JWT_SECRET,
        PGRST_SERVER_PORT: String(PORTS.rest),
        PGRST_LOG_LEVEL: 'crit',
      },
    }),
    spawn(
      process.env.DENO ?? 'deno',
      ['run', '--no-lock', '--node-modules-dir=none', '--allow-net', '--allow-env',
        new URL('../supabase/functions/resolve-weekend-bracket/index.ts', import.meta.url).pathname],
      {
        stdio: ['ignore', 'ignore', 'inherit'],
        env: {
          ...env,
          SUPABASE_URL: `http://localhost:${PORTS.api}`,
          SUPABASE_SERVICE_ROLE_KEY: token('service_role'),
          RAPIDAPI_KEY: '',
          NO_PROXY: 'localhost,127.0.0.1',
        },
      }
    ),
  ];

  const routes = [
    ['/rest/v1', PORTS.rest],
    ['/functions/v1/resolve-weekend-bracket', PORTS.resolver],
  ];
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
  const api = http.createServer((req, res) => {
    const route = routes.find(([prefix]) => req.url.startsWith(prefix));
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
    if (!route) return res.writeHead(404, cors).end('{}');
    const headers = { ...req.headers };
    // The app sends its publishable key here, which PostgREST can't read.
    if (!headers.authorization?.includes('.')) delete headers.authorization;
    const upstream = http.request(
      { port: route[1], host: '127.0.0.1', method: req.method, path: req.url.slice(route[0].length) || '/', headers },
      (answer) => {
        res.writeHead(answer.statusCode, { ...answer.headers, ...cors });
        answer.pipe(res);
      }
    );
    upstream.on('error', () => res.writeHead(502, cors).end('{}'));
    req.pipe(upstream);
  });
  api.listen(PORTS.api);

  return () => {
    children.forEach((child) => child.kill());
    api.close();
  };
}

async function resolve(date) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(`http://localhost:${PORTS.api}/functions/v1/resolve-weekend-bracket`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ forceDate: date }),
    });
    if (response.ok) return response.json();
    if (attempt === 60) throw new Error(`Ranking failed for ${date}: ${await response.text()}`);
    await new Promise((done) => setTimeout(done, 500)); // still starting up
  }
}

// Made-up visitors. Blockbusters draw a bigger crowd, and people mostly
// like the better known songs.
async function castVisitorLikes(db, date, albumsByDate) {
  const day = weekday(date);
  const weekStart = addDays(date, day === 0 ? -6 : 1 - day);
  const { rows: songs } = await db.query(
    day === 6
      ? `SELECT t.id, t.popularity, a.scheduled_date::text AS date FROM weekend_bracket_tracks b
         JOIN scheduled_album_tracks t ON t.id = b.scheduled_track_id
         JOIN scheduled_albums a ON a.id = t.scheduled_album_id
         WHERE b.week_start_date = $1 ORDER BY b.source_date, b.day_rank`
      : day === 0
        ? `SELECT t.id, t.popularity, a.scheduled_date::text AS date FROM sunday_finalists f
           JOIN scheduled_album_tracks t ON t.id = f.scheduled_track_id
           JOIN scheduled_albums a ON a.id = t.scheduled_album_id
           WHERE f.week_start_date = $1 ORDER BY f.saturday_rank`
        : `SELECT t.id, t.popularity, a.scheduled_date::text AS date FROM scheduled_album_tracks t
           JOIN scheduled_albums a ON a.id = t.scheduled_album_id
           WHERE a.scheduled_date = $1 ORDER BY t.track_number`,
    [day === 6 || day === 0 ? weekStart : date]
  );

  const pull = (songDate) => (albumsByDate.get(songDate).blockbuster ? 1.5 : 1);
  const crowd = day === 6 || day === 0 ? 70 : 60 * pull(date);
  const visitors = Math.round(crowd * (0.6 + 0.8 * random()));
  const weights = songs.map((s) => (s.popularity / 100) ** 2 * pull(s.date) * (0.5 + random()));
  const total = weights.reduce((sum, weight) => sum + weight, 0);

  const liked = [];
  for (let i = 0; i < visitors; i += 1) {
    let point = random() * total;
    const index = weights.findIndex((weight) => (point -= weight) <= 0);
    liked.push(songs[Math.max(index, 0)].id);
  }
  await db.query(
    `INSERT INTO song_votes (device_id, scheduled_track_id, scheduled_date)
     SELECT 'practice-' || gen_random_uuid(), track, $2 FROM unnest($1::uuid[]) AS track`,
    [liked, date]
  );
  return visitors;
}

async function collectResults(db, albumsByDate) {
  const { rows: albums } = await db.query(
    `SELECT r.week_start_date::text AS week, r.final_rank AS rank, r.score, a.album_name AS album,
            a.artist_name AS artist, a.scheduled_date::text AS date
     FROM weekly_album_rankings r JOIN scheduled_albums a ON a.id = r.scheduled_album_id
     ORDER BY 1, 2`
  );
  // Champions are filed under the Monday after the week they won.
  const { rows: songs } = await db.query(
    `SELECT (c.week_start_date - 7)::text AS week, c.final_rank AS rank, c.vote_count AS likes,
            t.track_name AS song, t.artist_name AS artist
     FROM weekly_champions c JOIN scheduled_album_tracks t ON t.id = c.scheduled_track_id
     ORDER BY 1, 2`
  );
  const { rows: likes } = await db.query(
    `SELECT count(*) FILTER (WHERE is_starter)::int AS starter,
            count(*) FILTER (WHERE NOT is_starter)::int AS visitors FROM song_votes`
  );
  const weeks = [...new Set(albums.map((a) => a.week))].map((week) => ({
    week,
    albums: albums
      .filter((a) => a.week === week)
      .map(({ week: _, date, ...a }) => ({ ...a, date, genre: albumsByDate.get(date).genre })),
    songs: songs.filter((s) => s.week === week).map(({ week: _, ...s }) => s),
  }));
  return { start: START, end: addDays(START, DAYS - 1), albumsPlayed: albumsByDate.size, likes: likes[0], weeks };
}

const db = await createDatabase();
const stop = startApi();
try {
  const albumsByDate = await scheduleAlbums(db, JSON.parse(read('./data/albums.json')));
  for (let i = 0; i < DAYS; i += 1) {
    const date = addDays(START, i);
    await resolve(date);
    await castVisitorLikes(db, date, albumsByDate);
    // The live app repeats this hourly. A repeat must not add likes twice.
    const repeat = await resolve(date);
    if (repeat.starterLikesAdded !== 0) throw new Error(`Starter likes were added twice on ${date}`);
  }
  const results = await collectResults(db, albumsByDate);
  mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
  writeFileSync(new URL('./results/weekly.json', import.meta.url), `${JSON.stringify(results, null, 1)}\n`);
  console.log(`${results.albumsPlayed} albums, ${results.weeks.length} finished weeks`, results.likes);
  if (process.argv.includes('--serve')) {
    console.log(`Practice API on http://localhost:${PORTS.api}. Press Ctrl+C to stop.`);
    await new Promise((done) => process.once('SIGINT', done).once('SIGTERM', done));
  }
} finally {
  stop();
  await db.end();
}
