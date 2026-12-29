-- Phase 10: Customer Dashboard Preferences, Comparisons, Recently Viewed & Visit Cancellation
-- Extends existing schema without duplicating tables or weakening RLS.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_property_type TEXT,
  ADD COLUMN IF NOT EXISTS budget_preference TEXT;

CREATE TABLE IF NOT EXISTS public.property_comparisons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, property_id)
);

CREATE TABLE IF NOT EXISTS public.recently_viewed (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, property_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_props_customer ON public.saved_properties(customer_id);
CREATE INDEX IF NOT EXISTS idx_comparisons_customer ON public.property_comparisons(customer_id);
CREATE INDEX IF NOT EXISTS idx_recently_viewed_customer ON public.recently_viewed(customer_id, viewed_at DESC);

ALTER TABLE public.property_comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recently_viewed ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "comparisons_customer_all" ON public.property_comparisons;
CREATE POLICY "comparisons_customer_all" ON public.property_comparisons
  FOR ALL USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS "recently_viewed_customer_all" ON public.recently_viewed;
CREATE POLICY "recently_viewed_customer_all" ON public.recently_viewed
  FOR ALL USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

ALTER TABLE public.site_visit_requests
  DROP CONSTRAINT IF EXISTS site_visit_requests_status_check;
ALTER TABLE public.site_visit_requests
  ADD CONSTRAINT site_visit_requests_status_check CHECK (
    status IN ('pending', 'accepted', 'rescheduled', 'rejected', 'completed', 'cancelled')
  );

DROP POLICY IF EXISTS "visits_customer_cancel" ON public.site_visit_requests;
CREATE POLICY "visits_customer_cancel" ON public.site_visit_requests
  FOR UPDATE USING (auth.uid() = customer_id AND status IN ('pending', 'rescheduled'))
  WITH CHECK (auth.uid() = customer_id AND status = 'cancelled');
