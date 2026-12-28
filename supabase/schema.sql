-- Virtual Ahmedabad — Supabase Real Estate & Builder Portal Schema
-- Run this in your Supabase SQL Editor to enable live builder registration,
-- project submissions, media uploads, and admin approval workflow.

-- 1. Builder Profiles
create table if not exists public.builders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null unique,
  company_name text not null,
  rera_registration text,
  contact_email text not null,
  contact_phone text,
  website_url text,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Real Estate Projects (Admin approval required before public visibility)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  builder_id uuid references public.builders(id) on delete cascade not null,
  project_name text not null,
  builder_name text not null,
  category text not null check (category in (
    'Residential Apartments', 'Villas', 'Commercial Offices',
    'Shops', 'Showrooms', 'Plots'
  )),
  project_status text not null check (project_status in (
    'Under Construction', 'Ready to Move'
  )),
  locality text not null,
  address text not null,
  osm_building_id text,
  google_place_id text,
  lat double precision not null,
  lng double precision not null,
  local_x double precision,
  local_z double precision,
  description text,
  starting_price text,
  configurations text,
  amenities jsonb default '[]'::jsonb,
  images jsonb default '[]'::jsonb,
  floor_plans jsonb default '[]'::jsonb,
  brochure_url text,
  website_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- 3. Customer Enquiries & Site Visit Bookings
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  project_name text not null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  visit_date date,
  enquiry_type text not null default 'enquiry' check (enquiry_type in ('enquiry', 'site_visit')),
  notes text,
  created_at timestamptz not null default now()
);

-- Row Level Security (RLS)
alter table public.builders enable row level security;
alter table public.projects enable row level security;
alter table public.enquiries enable row level security;

-- Public can read ONLY approved projects
create policy "Public read approved projects"
  on public.projects for select
  using (status = 'approved');

-- Builders can read/insert/update their own pending/rejected projects
create policy "Builders manage own projects"
  on public.projects for all
  using (auth.uid() in (select user_id from public.builders where id = builder_id))
  with check (
    auth.uid() in (select user_id from public.builders where id = builder_id)
    and status <> 'approved' -- Prevent self-approval; requires admin role
  );

-- Builders manage own profile
create policy "Builders manage own profile"
  on public.builders for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Public can submit enquiries / site visits
create policy "Public insert enquiries"
  on public.enquiries for insert
  with check (true);
