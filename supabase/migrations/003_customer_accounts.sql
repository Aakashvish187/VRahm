-- Phase 17: Customer Accounts, Saved Properties, Site Visits & Notifications
-- Preserves existing tables from schema.sql and 002_portal_system.sql

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS preferred_localities TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS notification_consent BOOLEAN NOT NULL DEFAULT FALSE;

-- Saved / Favorite Properties (Customer-owned)
CREATE TABLE IF NOT EXISTS public.saved_properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, property_id)
);

-- Site Visit Requests (Pending until Builder accepts/reschedules)
CREATE TABLE IF NOT EXISTS public.site_visit_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id UUID REFERENCES public.properties(id) ON DELETE SET NULL,
  builder_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  project_name TEXT NOT NULL,
  preferred_date DATE NOT NULL,
  preferred_time TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'accepted', 'rescheduled', 'rejected', 'completed')
  ),
  builder_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- In-App Customer Notifications (Only created when consent is enabled)
CREATE TABLE IF NOT EXISTS public.customer_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'info',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add customer_id ownership to property_enquiries if missing
ALTER TABLE public.property_enquiries
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.saved_properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_visit_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_notifications ENABLE ROW LEVEL SECURITY;

-- RLS: Saved Properties (Customer only)
DROP POLICY IF EXISTS "saved_props_customer_all" ON public.saved_properties;
CREATE POLICY "saved_props_customer_all" ON public.saved_properties
  FOR ALL USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

-- RLS: Site Visit Requests
DROP POLICY IF EXISTS "visits_customer_select" ON public.site_visit_requests;
CREATE POLICY "visits_customer_select" ON public.site_visit_requests
  FOR SELECT USING (auth.uid() = customer_id OR auth.uid() = builder_id OR public.is_admin());

DROP POLICY IF EXISTS "visits_customer_insert" ON public.site_visit_requests;
CREATE POLICY "visits_customer_insert" ON public.site_visit_requests
  FOR INSERT WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS "visits_builder_update" ON public.site_visit_requests;
CREATE POLICY "visits_builder_update" ON public.site_visit_requests
  FOR UPDATE USING (auth.uid() = builder_id OR public.is_admin());

-- RLS: Customer Notifications (Customer only)
DROP POLICY IF EXISTS "notif_customer_all" ON public.customer_notifications;
CREATE POLICY "notif_customer_all" ON public.customer_notifications
  FOR ALL USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

-- RLS: Customer can read their own enquiries without exposing other customers
DROP POLICY IF EXISTS "enquiries_customer_select" ON public.property_enquiries;
CREATE POLICY "enquiries_customer_select" ON public.property_enquiries
  FOR SELECT USING (auth.uid() = customer_id OR auth.uid() = builder_id OR public.is_admin());
