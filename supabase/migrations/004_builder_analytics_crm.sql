-- Phase 20: Builder Analytics, Event Tracking & Lead Management CRM
-- Preserves all existing tables from schema.sql, 002_portal_system.sql, and 003_customer_accounts.sql

CREATE TABLE IF NOT EXISTS public.property_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'property_impression',
      'property_details_viewed',
      'property_saved',
      'property_compared',
      'navigation_requested',
      'navigation_started',
      'navigation_arrived',
      'virtual_tour_started',
      'virtual_tour_completed',
      'builder_website_clicked',
      'enquiry_submitted',
      'site_visit_requested'
    )
  ),
  property_id TEXT NOT NULL,
  builder_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  session_id TEXT NOT NULL,
  locality TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prop_events_builder_time ON public.property_events(builder_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prop_events_prop_type ON public.property_events(property_id, event_type);
CREATE INDEX IF NOT EXISTS idx_prop_events_locality ON public.property_events(locality);

CREATE TABLE IF NOT EXISTS public.builder_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id TEXT,
  builder_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  project_name TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT,
  customer_phone TEXT,
  enquiry_message TEXT,
  preferred_contact TEXT DEFAULT 'phone',
  site_visit_preference TEXT,
  lead_source TEXT DEFAULT 'showroom',
  status TEXT NOT NULL DEFAULT 'new' CHECK (
    status IN (
      'new',
      'contacted',
      'interested',
      'site_visit_scheduled',
      'site_visit_completed',
      'converted',
      'not_interested'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_builder_leads_builder ON public.builder_leads(builder_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.lead_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.builder_leads(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lead_followups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.builder_leads(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  followup_date DATE NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.property_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.builder_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_followups ENABLE ROW LEVEL SECURITY;

-- Events: anyone can insert non-PII events; only owning builder or admin can read
DROP POLICY IF EXISTS "events_insert_all" ON public.property_events;
CREATE POLICY "events_insert_all" ON public.property_events
  FOR INSERT WITH CHECK (TRUE);

DROP POLICY IF EXISTS "events_select_builder" ON public.property_events;
CREATE POLICY "events_select_builder" ON public.property_events
  FOR SELECT USING (auth.uid() = builder_id OR public.is_admin());

-- Leads: customer/public can submit; only owning builder or admin can read/update
DROP POLICY IF EXISTS "leads_insert_all" ON public.builder_leads;
CREATE POLICY "leads_insert_all" ON public.builder_leads
  FOR INSERT WITH CHECK (TRUE);

DROP POLICY IF EXISTS "leads_select_owner" ON public.builder_leads;
CREATE POLICY "leads_select_owner" ON public.builder_leads
  FOR SELECT USING (auth.uid() = builder_id OR auth.uid() = customer_id OR public.is_admin());

DROP POLICY IF EXISTS "leads_update_builder" ON public.builder_leads;
CREATE POLICY "leads_update_builder" ON public.builder_leads
  FOR UPDATE USING (auth.uid() = builder_id OR public.is_admin());

-- Lead Notes & Followups: strictly owning builder or admin
DROP POLICY IF EXISTS "lead_notes_builder" ON public.lead_notes;
CREATE POLICY "lead_notes_builder" ON public.lead_notes
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.builder_leads l
      WHERE l.id = lead_notes.lead_id AND (l.builder_id = auth.uid() OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "lead_followups_builder" ON public.lead_followups;
CREATE POLICY "lead_followups_builder" ON public.lead_followups
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.builder_leads l
      WHERE l.id = lead_followups.lead_id AND (l.builder_id = auth.uid() OR public.is_admin())
    )
  );
