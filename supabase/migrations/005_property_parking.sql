-- Phase 24: Verified Parking Entrance Coordinates & Pricing Support
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS parking_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS parking_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS parking_note TEXT,
  ADD COLUMN IF NOT EXISTS starting_price NUMERIC;

CREATE TABLE IF NOT EXISTS public.property_parking_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  builder_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entrance_lat DOUBLE PRECISION NOT NULL,
  entrance_lng DOUBLE PRECISION NOT NULL,
  instructions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.property_parking_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "parking_public_published" ON public.property_parking_locations;
CREATE POLICY "parking_public_published" ON public.property_parking_locations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = property_parking_locations.property_id
        AND (p.status = 'published' OR p.builder_id = auth.uid() OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "parking_builder_manage" ON public.property_parking_locations;
CREATE POLICY "parking_builder_manage" ON public.property_parking_locations
  FOR ALL USING (auth.uid() = builder_id OR public.is_admin())
  WITH CHECK (auth.uid() = builder_id OR public.is_admin());
