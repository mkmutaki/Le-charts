import { Trophy } from 'lucide-react';
import { WeeklyAlbum } from '@/lib/stores/useWeekendStore';
import { formatScheduledDate } from '@/lib/dateUtils';
import { cn } from '@/lib/utils';

export const WeeklyAlbumChart = ({ albums }: { albums: WeeklyAlbum[] }) => {
  if (albums.length === 0) return null;

  return (
    <section aria-labelledby="album-chart-title" className="mb-8 rounded-xl border bg-card p-4 md:p-5 shadow-sm">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 id="album-chart-title" className="flex items-center gap-2 font-semibold">
          <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
          Album chart
        </h2>
        <p className="text-xs text-muted-foreground">
          Week of {formatScheduledDate(albums[0].weekStartDate)}
        </p>
      </div>

      <ol className="-mx-1 flex gap-3 overflow-x-auto p-1">
        {albums.map((album) => (
          <li key={album.scheduledAlbumId} className="w-24 flex-shrink-0 md:w-auto md:flex-1 md:min-w-0">
            <div className="relative">
              <img
                src={album.artworkUrl}
                alt=""
                className={cn(
                  'aspect-square w-full rounded-lg object-cover',
                  album.finalRank === 1 && 'ring-2 ring-amber-400'
                )}
                loading="lazy"
              />
              <span className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-md bg-black/75 px-1.5 text-xs font-semibold text-white">
                {album.finalRank}
              </span>
            </div>
            <p className="mt-2 truncate text-sm font-medium" title={album.albumName}>
              {album.albumName}
            </p>
            <p className="truncate text-xs text-muted-foreground">{album.artistName}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{album.score} likes</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        Ranked by likes on each album's five most liked songs.
      </p>
    </section>
  );
};
