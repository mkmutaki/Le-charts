import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  STARTER_LIKES_LIMIT,
  StarterLikeSettings,
  getStarterLikeSettings,
  removeAllStarterLikes,
  saveStarterLikeSettings,
} from '@/lib/services/starterLikesService';

export const StarterLikesPanel = () => {
  const [settings, setSettings] = useState<StarterLikeSettings | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    getStarterLikeSettings().then(setSettings);
  }, []);

  if (!settings) return null;

  const isValid =
    settings.minLikes >= 0 &&
    settings.minLikes <= settings.maxLikes &&
    settings.maxLikes <= STARTER_LIKES_LIMIT;

  const save = async (next: StarterLikeSettings) => {
    setIsSaving(true);
    const result = await saveStarterLikeSettings(next);
    setIsSaving(false);

    if (!result.success) {
      toast.error(result.error ?? 'Failed to save starter likes');
      return false;
    }

    setSettings(next);
    return true;
  };

  const handleToggle = async (enabled: boolean) => {
    if (await save({ ...settings, enabled })) {
      toast.success(enabled ? 'Starter likes are on' : 'Starter likes are off');
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Turn starter likes off and remove every one added so far? Real likes stay. Finished weekly results do not change.'
      )
    ) {
      return;
    }

    if (!(await save({ ...settings, enabled: false }))) return;

    const result = await removeAllStarterLikes();
    if (result.success) {
      toast.success('Starter likes removed');
    } else {
      toast.error(result.error ?? 'Failed to remove starter likes');
    }
  };

  const numberField = (label: string, key: 'minLikes' | 'maxLikes') => (
    <label className="flex items-center gap-2 text-sm">
      {label}
      <input
        type="number"
        min={0}
        max={STARTER_LIKES_LIMIT}
        value={settings[key]}
        onChange={(e) => setSettings({ ...settings, [key]: Math.trunc(Number(e.target.value)) })}
        className="w-16 rounded-md border bg-background px-2 py-1 text-sm"
      />
    </label>
  );

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold">Starter likes</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Gives every song up for voting a few likes each day. They count in the ranking, and
            the chart tells visitors they are included.
          </p>
        </div>
        <Switch
          checked={settings.enabled}
          onCheckedChange={handleToggle}
          disabled={isSaving || !isValid}
          aria-label="Starter likes"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        {numberField('Fewest per song', 'minLikes')}
        {numberField('Most per song', 'maxLikes')}
        <Button
          size="sm"
          disabled={isSaving || !isValid}
          onClick={async () => {
            if (await save(settings)) toast.success('Starter likes saved');
          }}
        >
          Save
        </Button>
        <Button size="sm" variant="outline" disabled={isSaving} onClick={handleRemove}>
          Remove all starter likes
        </Button>
      </div>
      {!isValid && (
        <p className="mt-2 text-sm text-destructive">
          Use whole numbers from 0 to {STARTER_LIKES_LIMIT}, with the fewest no higher than the most.
        </p>
      )}
    </div>
  );
};
