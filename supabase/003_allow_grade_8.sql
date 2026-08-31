-- =====================================================================
-- Mentoring Club — fix 003: 8th graders are mentors too
--
-- The roster's grade check was 9-12, inherited from a high-school-only
-- assumption. Mentoring takes 8th graders, so the floor moves to 8.
--
-- Run in Supabase -> SQL Editor. Safe to re-run.
-- =====================================================================

alter table public.mentors drop constraint if exists mentors_grade_check;

alter table public.mentors
  add constraint mentors_grade_check check (grade between 8 and 12);
