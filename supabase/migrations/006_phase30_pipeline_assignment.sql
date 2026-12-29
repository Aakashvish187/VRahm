-- Phase 30: Non-destructive extension for Lead Assignment
ALTER TABLE public.builder_leads
  ADD COLUMN IF NOT EXISTS assigned_rep TEXT;
