-- Virtual Ahmedabad — Phase 14 Builder Portal & Admin Approval Migration
-- Preserves existing builders, projects, and enquiries tables.

-- 1. User Role Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer' check (role in ('customer', 'builder', 'admin')),
  full_name text,
  phone text,
  created_at timestamptz not null default now()
);

-- 2. Portal Properties (Full lifecycle: draft -> submitted -> under_review -> approved -> published)
create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  builder_id uuid references public.builders(id) on delete cascade not null,
  project_name text not null,
  builder_name text not null,
  property_type text not null check (property_type in ('Residential', 'Commercial', 'Mixed Use')),
  category text not null,
  locality text not null,
  address text not null,
  lat double precision not null,
  lng double precision not null,
  local_x double precision,
  local_z double precision,
  osm_building_id text,
  description text,
  official_website text,
  contact_number text,
  contact_email text,
  amenities jsonb default '[]'::jsonb,
  brochure_url text,
  project_status text not null default 'Under Construction',
  status text not null default 'draft' check (
    status in ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'published')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Property Media (Photos, Floor Plans, Renders)
create table if not exists public.property_media (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id) on delete cascade not null,
  media_type text not null check (media_type in ('photo', 'floor_plan', 'exterior_render')),
  url text not null,
  caption text,
  created_at timestamptz not null default now()
);

-- 4. Property 3D Models (GLB/GLTF)
create table if not exists public.property_models (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id) on delete cascade not null,
  model_type text not null check (model_type in ('building_glb', 'floor_plan_3d', 'interior_glb')),
  url text not null,
  floor_label text,
  builder_verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- 5. Customer Enquiries (Private to builder + admin)
create table if not exists public.property_enquiries (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id) on delete cascade not null,
  builder_id uuid references public.builders(id) on delete cascade not null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  enquiry_type text not null check (enquiry_type in ('contact_builder', 'site_visit', 'more_info')),
  message text,
  status text not null default 'new' check (status in ('new', 'contacted', 'scheduled', 'closed')),
  created_at timestamptz not null default now()
);

-- 6. Admin Approval Audit Log
create table if not exists public.property_approvals (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id) on delete cascade not null,
  admin_user_id uuid references auth.users(id) on delete set null,
  from_status text not null,
  to_status text not null,
  notes text,
  created_at timestamptz not null default now()
);

-- Enable RLS on all new tables
alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.property_media enable row level security;
alter table public.property_models enable row level security;
alter table public.property_enquiries enable row level security;
alter table public.property_approvals enable row level security;

-- Helper function for admin check
create or replace function public.is_admin()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- Profiles: users read/update own; admin reads all
create policy "Users manage own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id and role <> 'admin');
create policy "Admin read profiles" on public.profiles
  for select using (public.is_admin());

-- Properties: public reads ONLY published; builders manage own (cannot self-approve/publish); admin manages all
create policy "Public read published properties" on public.properties
  for select using (status = 'published');
create policy "Builders manage own draft/submitted properties" on public.properties
  for all
  using (auth.uid() in (select user_id from public.builders where id = builder_id))
  with check (
    auth.uid() in (select user_id from public.builders where id = builder_id)
    and status in ('draft', 'submitted')
  );
create policy "Admin manage all properties" on public.properties
  for all using (public.is_admin());

-- Media & Models: public reads media/models of published properties; builders manage own
create policy "Public read published media" on public.property_media
  for select using (exists (select 1 from public.properties p where p.id = property_id and p.status = 'published'));
create policy "Builders manage own media" on public.property_media
  for all using (exists (
    select 1 from public.properties p join public.builders b on b.id = p.builder_id
    where p.id = property_id and b.user_id = auth.uid()
  ));

create policy "Public read published models" on public.property_models
  for select using (exists (select 1 from public.properties p where p.id = property_id and p.status = 'published'));
create policy "Builders manage own models" on public.property_models
  for all using (exists (
    select 1 from public.properties p join public.builders b on b.id = p.builder_id
    where p.id = property_id and b.user_id = auth.uid()
  ));

-- Enquiries: anyone can insert; ONLY owning builder or admin can read/update (never public!)
create policy "Public submit property enquiry" on public.property_enquiries
  for insert with check (true);
create policy "Builder read own enquiries" on public.property_enquiries
  for select using (auth.uid() in (select user_id from public.builders where id = builder_id));
create policy "Admin read all enquiries" on public.property_enquiries
  for all using (public.is_admin());

-- Approvals: admin only
create policy "Admin manage approvals" on public.property_approvals
  for all using (public.is_admin());
