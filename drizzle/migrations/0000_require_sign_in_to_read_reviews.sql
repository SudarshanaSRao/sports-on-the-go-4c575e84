ALTER POLICY "Reviews are viewable by everyone" ON public.reviews TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Reviews are viewable by everyone" ON public.reviews RENAME TO "Signed-in users can view reviews";

-- Regression checks run within this migration's transaction, with no row changes.
SELECT set_config('app.reviews_expected_count', (SELECT count(*)::text FROM public.reviews), true);
SELECT set_config('app.reviews_expected_ratings', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY reviewee_id)::text FROM (SELECT reviewee_id, count(*) AS review_count, avg(overall_rating) AS average_rating FROM public.reviews GROUP BY reviewee_id) r), '[]'), true);

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.reviews) THEN
    RAISE EXCEPTION 'Signed-out visitors must not read reviews';
  END IF;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
DO $$ DECLARE actual_ratings text; BEGIN
  IF (SELECT count(*) FROM public.reviews) <> current_setting('app.reviews_expected_count')::bigint THEN
    RAISE EXCEPTION 'Signed-in users must retain every review';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY reviewee_id)::text, '[]') INTO actual_ratings FROM (SELECT reviewee_id, count(*) AS review_count, avg(overall_rating) AS average_rating FROM public.reviews GROUP BY reviewee_id) r;
  IF actual_ratings::jsonb <> current_setting('app.reviews_expected_ratings')::jsonb THEN
    RAISE EXCEPTION 'Player review counts and rating averages must remain unchanged';
  END IF;
END $$;

-- A session without a user identity must fail closed, even with this role.
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.reviews) THEN
    RAISE EXCEPTION 'Missing user identity must not allow review reads';
  END IF;
END $$;
RESET ROLE;