# Practice run

Plays 100 days of Le-charts on a local database, from December 28, 2026 to
April 6, 2027, and saves every weekly result. It never touches the live app.

- `lineup.mjs` is the calendar, picked by hand: 72 albums, one per weekday. Each
  full week has at least two blockbusters from any year, plus fan favorites.
- `fetch-albums.mjs` gets track lists and artwork from iTunes. It saves
  `data/albums.json` for the practice run and `data/live-schedule.json` for the
  "Import albums" button on the admin page.
- `run.mjs` plays the calendar. Each day it calls the app's own
  `resolve-weekend-bracket` function, then adds likes from made-up visitors.
  Results go to `results/weekly.json`.
- `practice-schema.sql` rebuilds the live tables that aren't in the migrations.

## Run it

You need PostgreSQL, [PostgREST](https://github.com/PostgREST/postgrest/releases)
and [Deno](https://deno.com).

```sh
npm ci
PRACTICE_PG=postgres://postgres@localhost:5432 node simulation/run.mjs --serve
```

`POSTGREST` and `DENO` can point to the programs if they aren't on your path.
With `--serve`, the practice API stays up. View it in the app with:

```sh
VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_PUBLISHABLE_KEY=practice npm run dev
```

The app shows the album for your computer's date, so set the date inside the
practice period to see a chart.
