import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatScheduledDate } from '@/lib/dateUtils';
import {
  AlbumImportEntry,
  AlbumImportResult,
  importAlbums,
  parseAlbumImport,
} from '@/lib/services/albumImportService';

export const AlbumImportPanel = ({ onImported }: { onImported: () => void }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [problems, setProblems] = useState<AlbumImportResult[]>([]);

  const handleFile = async (file: File) => {
    let entries: AlbumImportEntry[];
    try {
      entries = parseAlbumImport(await file.text());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read this file');
      return;
    }

    const dates = entries.map((entry) => entry.date).sort();
    if (
      !window.confirm(
        `Schedule ${entries.length} albums from ${formatScheduledDate(dates[0])} to ${formatScheduledDate(dates[dates.length - 1])}? Days that already have an album are left alone.`
      )
    ) {
      return;
    }

    setProblems([]);
    setProgress({ done: 0, total: entries.length });
    const results = await importAlbums(entries, (done) =>
      setProgress({ done, total: entries.length })
    );
    setProgress(null);
    setProblems(results.filter((result) => result.status !== 'scheduled'));
    toast.success(
      `Scheduled ${results.filter((result) => result.status === 'scheduled').length} of ${results.length} albums`
    );
    onImported();
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold">Import albums</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Schedule many albums at once from a JSON file with a date, title and artist for each.
          </p>
        </div>
        <Button size="sm" disabled={progress !== null} onClick={() => inputRef.current?.click()}>
          <Upload className="mr-1.5 h-4 w-4" />
          {progress ? `${progress.done} of ${progress.total}` : 'Choose file'}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Album JSON file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // lets the same file be chosen again
            if (file) handleFile(file);
          }}
        />
      </div>

      {problems.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
          {problems.map(({ entry, message }) => (
            <li key={entry.date}>
              {formatScheduledDate(entry.date)}, {entry.title}: {message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
