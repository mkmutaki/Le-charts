import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getStarterLikeSettings, saveStarterLikeSettings } from './starterLikesService';

const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: fromMock } }));

const settings = { enabled: true, minLikes: 5, maxLikes: 25 };

describe('starterLikesService', () => {
  beforeEach(() => fromMock.mockReset());

  function mockUpdate(result: { data: unknown; error: { message: string } | null }) {
    const update = vi.fn(() => ({ eq: () => ({ select: () => Promise.resolve(result) }) }));
    fromMock.mockReturnValue({ update });
    return update;
  }

  it('saves settings', async () => {
    const update = mockUpdate({ data: [{ id: true }], error: null });

    expect(await saveStarterLikeSettings(settings)).toEqual({ success: true });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true, min_likes: 5, max_likes: 25 })
    );
  });

  it('reports failure when row level security matches no row', async () => {
    mockUpdate({ data: [], error: null });

    expect((await saveStarterLikeSettings(settings)).success).toBe(false);
  });

  it('returns null when settings cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fromMock.mockReturnValue({
      select: () => ({
        maybeSingle: () => Promise.resolve({ data: null, error: { message: 'missing table' } }),
      }),
    });

    expect(await getStarterLikeSettings()).toBeNull();
  });
});
