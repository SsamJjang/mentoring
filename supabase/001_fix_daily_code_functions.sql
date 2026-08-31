-- =====================================================================
-- Mentoring Club — fix 001: "column reference on_date is ambiguous"
--
-- today_code() and rotate_code() were declared RETURNS TABLE (on_date,
-- code, created_at). Those names become OUT parameters, so inside the
-- function body `on conflict (on_date)` could refer either to the OUT
-- parameter or to daily_codes.on_date — Postgres refuses to guess.
--
-- Both now return SETOF public.daily_codes, which declares no parameter
-- names at all, so every bare column reference is unambiguous.
--
-- DROP is required: CREATE OR REPLACE cannot change a function's return
-- type. Run this whole file in Supabase -> SQL Editor. Safe to re-run.
--
-- Nothing else changes: the officer check, the daily rollover, and the
-- fact that the code is never readable from the browser are all as before.
-- =====================================================================

drop function if exists public.today_code();
drop function if exists public.rotate_code();

create or replace function public.today_code()
returns setof public.daily_codes
language plpgsql security definer set search_path = public as $fn$
declare
  d date := public.club_today();
begin
  if not public.is_officer() then
    raise exception 'officers_only: only officers can see the daily code'
      using errcode = '42501';
  end if;

  insert into public.daily_codes (on_date, code, created_by)
  values (d, public.new_code(), auth.uid())
  on conflict (on_date) do nothing;

  return query select * from public.daily_codes where on_date = d;
end;
$fn$;

create or replace function public.rotate_code()
returns setof public.daily_codes
language plpgsql security definer set search_path = public as $fn$
declare
  d date := public.club_today();
begin
  if not public.is_officer() then
    raise exception 'officers_only: only officers can rotate the daily code'
      using errcode = '42501';
  end if;

  insert into public.daily_codes (on_date, code, created_by)
  values (d, public.new_code(), auth.uid())
  on conflict (on_date) do update
    set code = public.new_code(), created_at = now(), created_by = auth.uid();

  return query select * from public.daily_codes where on_date = d;
end;
$fn$;
