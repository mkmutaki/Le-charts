import { supabase } from '@/integrations/supabase/client';

export interface StarterLikeSettings {
  enabled: boolean;
  minLikes: number;
  maxLikes: number;
}

export const STARTER_LIKES_LIMIT = 50;

export async function getStarterLikeSettings(): Promise<StarterLikeSettings | null> {
  const { data, error } = await supabase
    .from('starter_like_settings')
    .select('enabled,min_likes,max_likes')
    .maybeSingle();

  if (error) {
    console.error('Error fetching starter like settings:', error);
    return null;
  }

  return data
    ? { enabled: data.enabled, minLikes: data.min_likes, maxLikes: data.max_likes }
    : null;
}

/** Admin only, enforced by row level security. */
export async function saveStarterLikeSettings(
  settings: StarterLikeSettings
): Promise<{ success: boolean; error?: string }> {
  const { data, error } = await supabase
    .from('starter_like_settings')
    .update({
      enabled: settings.enabled,
      min_likes: settings.minLikes,
      max_likes: settings.maxLikes,
      updated_at: new Date().toISOString(),
    })
    .eq('id', true)
    .select('id');

  if (error) return { success: false, error: error.message };
  // Row level security hides the row instead of raising an error.
  if (!data || data.length === 0) {
    return { success: false, error: 'Only admins can change starter likes' };
  }

  return { success: true };
}

/** Admin only, enforced by row level security. Real likes are untouched. */
export async function removeAllStarterLikes(): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.from('song_votes').delete().eq('is_starter', true);
  return error ? { success: false, error: error.message } : { success: true };
}
