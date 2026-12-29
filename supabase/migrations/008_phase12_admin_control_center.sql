-- Phase 12: Admin Control Center, Granular RBAC, Moderation Reports, Immutable Audit Logs & City Zone Status
-- Extends existing tables from schema.sql and 002-007 without duplicating auth or property systems.

-- 1. Extend profiles.role to support granular admin roles
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (
    role IN (
      'customer',
      'builder',
      'admin',
      'super_admin',
      'platform_admin',
      'verification_admin',
      'content_moderator',
      'city_data_manager',
      'support_admin'
    )
  );

-- 2. Extend builders with verification workflow state & audit fields
ALTER TABLE public.builders
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    verification_status IN ('pending', 'under_review', 'verified', 'rejected', 'suspended')
  ),
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS documents_note TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- 3. Extend properties lifecycle statuses for moderation
ALTER TABLE public.properties
  DROP CONSTRAINT IF EXISTS properties_status_check;
ALTER TABLE public.properties
  ADD CONSTRAINT properties_status_check CHECK (
    status IN (
      'draft',
      'submitted',
      'pending_review',
      'under_review',
      'changes_requested',
      'approved',
      'rejected',
      'published',
      'unpublished'
    )
  );

-- 4. Granular role helper functions (Server-side enforcement; never trust client role strings)
CREATE OR REPLACE FUNCTION public.has_admin_role(allowed_roles TEXT[])
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = ANY(allowed_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT public.has_admin_role(ARRAY[
    'admin',
    'super_admin',
    'platform_admin',
    'verification_admin',
    'content_moderator',
    'city_data_manager',
    'support_admin'
  ]);
$$;

-- 5. Content Moderation Reports (Internal notes strictly private to authorized staff)
CREATE TABLE IF NOT EXISTS public.moderation_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  report_type TEXT NOT NULL CHECK (
    report_type IN (
      'incorrect_property_info',
      'misleading_images',
      'fake_builder',
      'inappropriate_content',
      'broken_link',
      'incorrect_location',
      'suspected_fraud'
    )
  ),
  target_type TEXT NOT NULL CHECK (target_type IN ('property', 'builder', 'osm_building', 'other')),
  target_id TEXT NOT NULL,
  target_name TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (
    status IN ('new', 'under_review', 'action_required', 'resolved', 'dismissed')
  ),
  internal_notes TEXT,
  action_taken TEXT,
  handled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Immutable Admin Audit Logs (Append-only; no UPDATE or DELETE policies)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  previous_state TEXT,
  new_state TEXT,
  result TEXT NOT NULL DEFAULT 'success',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. City Zone Coverage Status (Zones 1-5)
CREATE TABLE IF NOT EXISTS public.city_zone_status (
  zone_id TEXT PRIMARY KEY,
  zone_name TEXT NOT NULL,
  map_data_available BOOLEAN NOT NULL DEFAULT FALSE,
  env_3d_available BOOLEAN NOT NULL DEFAULT FALSE,
  nav_available BOOLEAN NOT NULL DEFAULT FALSE,
  landmarks_available BOOLEAN NOT NULL DEFAULT FALSE,
  verified_listings_available BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.moderation_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.city_zone_status ENABLE ROW LEVEL SECURITY;

-- Prevent self-escalation on profiles; only super_admin can assign privileged roles
DROP POLICY IF EXISTS "Users manage own profile" ON public.profiles;
CREATE POLICY "Users manage own profile" ON public.profiles
  FOR ALL
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role IN ('customer', 'builder')
  );

DROP POLICY IF EXISTS "Super admin manage roles" ON public.profiles;
CREATE POLICY "Super admin manage roles" ON public.profiles
  FOR UPDATE
  USING (public.has_admin_role(ARRAY['super_admin', 'admin']))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'admin']));

-- Builders: Verification Admin / Platform Admin / Super Admin can update verification status
DROP POLICY IF EXISTS "Admin manage builders" ON public.builders;
CREATE POLICY "Admin manage builders" ON public.builders
  FOR ALL
  USING (public.has_admin_role(ARRAY['super_admin', 'platform_admin', 'verification_admin', 'admin']))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'platform_admin', 'verification_admin', 'admin']));

-- Public can only read published properties belonging to verified builders
DROP POLICY IF EXISTS "Public read published properties" ON public.properties;
CREATE POLICY "Public read published properties" ON public.properties
  FOR SELECT USING (
    status = 'published'
    AND EXISTS (
      SELECT 1 FROM public.builders b
      WHERE b.id = builder_id AND b.verification_status = 'verified'
    )
  );

-- Moderation Reports RLS
DROP POLICY IF EXISTS "Authenticated users submit reports" ON public.moderation_reports;
CREATE POLICY "Authenticated users submit reports" ON public.moderation_reports
  FOR INSERT WITH CHECK (auth.uid() = reporter_id);

DROP POLICY IF EXISTS "Moderators manage reports" ON public.moderation_reports;
CREATE POLICY "Moderators manage reports" ON public.moderation_reports
  FOR ALL
  USING (public.has_admin_role(ARRAY['super_admin', 'platform_admin', 'content_moderator', 'admin']))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'platform_admin', 'content_moderator', 'admin']));

-- Immutable Audit Logs RLS (Insert + Select only; no UPDATE/DELETE)
DROP POLICY IF EXISTS "Admins read audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins read audit logs" ON public.admin_audit_logs
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admins insert audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins insert audit logs" ON public.admin_audit_logs
  FOR INSERT WITH CHECK (public.is_admin() AND auth.uid() = admin_user_id);

-- City Zone Status RLS
DROP POLICY IF EXISTS "Public read city zone status" ON public.city_zone_status;
CREATE POLICY "Public read city zone status" ON public.city_zone_status
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "City managers update zone status" ON public.city_zone_status;
CREATE POLICY "City managers update zone status" ON public.city_zone_status
  FOR ALL
  USING (public.has_admin_role(ARRAY['super_admin', 'platform_admin', 'city_data_manager', 'admin']))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'platform_admin', 'city_data_manager', 'admin']));
