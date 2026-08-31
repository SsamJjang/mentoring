-- =====================================================================
-- Mentoring Club — fix 002: remove the yearly hours goal
--
-- The club does not set a target number of hours, so the goal, the
-- progress bar, and the "% of goal" readout are all gone from the app.
-- This drops the column that backed them.
--
-- Run in Supabase -> SQL Editor. Safe to re-run.
-- =====================================================================

alter table public.club_settings drop column if exists hours_goal;
