-- Starter like settings looked admins up by user_roles.user_id, but is_admin(),
-- which the admin page uses, looks them up by user_roles.id. Admins could open
-- the page and still not change the settings. Both now use is_admin().
DROP POLICY IF EXISTS "Admins can update starter like settings" ON public.starter_like_settings;
CREATE POLICY "Admins can update starter like settings"
ON public.starter_like_settings FOR UPDATE TO authenticated
USING ((SELECT public.is_admin(auth.uid())))
WITH CHECK ((SELECT public.is_admin(auth.uid())));

-- Lets "Remove all starter likes" work for the same admins. Likes from visitors
-- are not covered.
DROP POLICY IF EXISTS "Admins can delete starter likes" ON public.song_votes;
CREATE POLICY "Admins can delete starter likes"
ON public.song_votes FOR DELETE TO authenticated
USING (is_starter AND (SELECT public.is_admin(auth.uid())));
