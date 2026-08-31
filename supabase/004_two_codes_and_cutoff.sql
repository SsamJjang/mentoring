-- =====================================================================
-- Mentoring Club — update 004: separate in/out codes, and a 7:00 PM cutoff
--
-- TWO CODES A DAY.
--   One code was not enough. A mentor who reads the sticky note once knows
--   it for the rest of the day, so they could clock in, leave, and clock
--   out from anywhere. A separate sign-OUT code — posted in the room, and
--   only useful at the end — means being at the desk when you leave too.
--   Both roll over at local midnight, as before.
--
-- THE 7:00 PM CUTOFF.
--   Replaces the old max_session_minutes cap. A session that is not closed
--   by the cutoff does not count at all: it is settled at 0 hours and
--   marked `voided`, rather than quietly credited with a capped figure.
--   Forgetting to clock out now costs the hour, which is the only thing
--   that reliably makes people remember.
--
-- Run in Supabase -> SQL Editor. Safe to re-run.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Settings: the cap goes, the cutoff arrives.
-- ---------------------------------------------------------------------
alter table public.club_settings
  add column if not exists cutoff_time time not null default '19:00';

alter table public.club_settings drop column if exists max_session_minutes;

comment on column public.club_settings.cutoff_time is
  'Local time by which a session must be closed. Later clock-outs count zero.';

-- ---------------------------------------------------------------------
-- 2. Sessions gain `voided` — settled, but deliberately worth nothing.
--    Kept as a row rather than deleted so the mentor can see WHY they got
--    no credit, and so an officer can correct a genuine case.
-- ---------------------------------------------------------------------
alter table public.sessions
  add column if not exists voided boolean not null default false;

-- ---------------------------------------------------------------------
-- 3. daily_codes is rebuilt with two codes.
--    Dropping is safe: these rows are one-day-only scratch data, and
--    today's codes regenerate the moment an officer opens the tab.
--    CASCADE also removes the functions that returned the old row shape;
--    they are recreated below.
-- ---------------------------------------------------------------------
drop table if exists public.daily_codes cascade;

create table public.daily_codes (
  on_date    date primary key,
  in_code    char(6) not null,
  out_code   char(6) not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);

alter table public.daily_codes enable row level security;
-- Still no policies, on purpose. today_code() is the only reader, and it
-- checks is_officer() itself. Nothing reaches the browser otherwise.

create or replace function public.new_code()
returns char(6) language sql volatile as $fn$
  select lpad((floor(random() * 1000000))::integer::text, 6, '0')::char(6);
$fn$;

-- The two codes are generated independently, so knowing one tells you
-- nothing about the other.
create or replace function public.today_code()
returns setof public.daily_codes
language plpgsql security definer set search_path = public as $fn$
declare
  d date := public.club_today();
begin
  if not public.is_officer() then
    raise exception 'officers_only: only officers can see the daily codes'
      using errcode = '42501';
  end if;

  insert into public.daily_codes (on_date, in_code, out_code, created_by)
  values (d, public.new_code(), public.new_code(), auth.uid())
  on conflict (on_date) do nothing;

  return query select * from public.daily_codes where on_date = d;
end;
$fn$;

-- p_which: 'in', 'out', or 'both'. Rotating just the one that leaked
-- avoids reprinting the other note.
create or replace function public.rotate_code(p_which text default 'both')
returns setof public.daily_codes
language plpgsql security definer set search_path = public as $fn$
declare
  d date := public.club_today();
begin
  if not public.is_officer() then
    raise exception 'officers_only: only officers can rotate the daily codes'
      using errcode = '42501';
  end if;

  if p_which not in ('in', 'out', 'both') then
    raise exception 'bad_argument: rotate which code - in, out, or both'
      using errcode = '22023';
  end if;

  insert into public.daily_codes (on_date, in_code, out_code, created_by)
  values (d, public.new_code(), public.new_code(), auth.uid())
  on conflict (on_date) do update
    set in_code    = case when p_which in ('in', 'both')
                          then public.new_code() else public.daily_codes.in_code end,
        out_code   = case when p_which in ('out', 'both')
                          then public.new_code() else public.daily_codes.out_code end,
        created_at = now(),
        created_by = auth.uid();

  return query select * from public.daily_codes where on_date = d;
end;
$fn$;

-- ---------------------------------------------------------------------
-- 4. The cutoff instant for a given service date, in the club's timezone.
-- ---------------------------------------------------------------------
create or replace function public.cutoff_at(p_on_date date)
returns timestamptz language sql stable security definer set search_path = public as $fn$
  select (p_on_date + coalesce(
            (select cutoff_time from public.club_settings where id), '19:00'::time
          )) at time zone public.club_tz();
$fn$;

-- ---------------------------------------------------------------------
-- 5. settle_session — now the one place BOTH the rounding rule and the
--    cutoff rule live.
-- ---------------------------------------------------------------------
create or replace function public.settle_session(p_id uuid, p_auto boolean default false)
returns public.sessions
language plpgsql security definer set search_path = public as $fn$
declare
  cfg    public.club_settings%rowtype;
  s      public.sessions%rowtype;
  v_raw  integer;
  v_row  public.sessions%rowtype;
begin
  select * into cfg from public.club_settings where id;
  select * into s from public.sessions where id = p_id and clock_out_at is null;
  if not found then
    raise exception 'not_clocked_in: there is no open session to close' using errcode = '22023';
  end if;

  v_raw := floor(extract(epoch from (now() - s.clock_in_at)) / 60)::integer;

  -- Below the grace window this was a mis-tap, not a shift. Delete and
  -- return NULL — never RAISE, which would roll the delete back and leave
  -- the mentor clocked in with a message saying they were not.
  if v_raw < cfg.grace_minutes then
    delete from public.sessions where id = s.id;
    return null;
  end if;

  -- Past the cutoff the session is settled but worth nothing. The row
  -- stays so the mentor can see why, and so an officer can override.
  if now() > public.cutoff_at(s.on_date) then
    update public.sessions
       set clock_out_at = now(),
           raw_minutes  = v_raw,
           hours        = 0,
           voided       = true,
           auto_closed  = p_auto
     where id = s.id
     returning * into v_row;
    return v_row;
  end if;

  update public.sessions
     set clock_out_at = now(),
         raw_minutes  = v_raw,
         hours        = public.round_generous(v_raw, cfg.round_minutes),
         voided       = false,
         auto_closed  = p_auto
   where id = s.id
   returning * into v_row;

  return v_row;
end;
$fn$;

-- ---------------------------------------------------------------------
-- 6. clock_in — checks the IN code, and refuses after the cutoff rather
--    than starting a session that could only ever be voided.
-- ---------------------------------------------------------------------
drop function if exists public.clock_in(text);

create or replace function public.clock_in(p_code text)
returns public.sessions
language plpgsql security definer set search_path = public as $fn$
declare
  v_uid   uuid := auth.uid();
  v_today date := public.club_today();
  v_code  char(6);
  v_open  public.sessions%rowtype;
  v_row   public.sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'not_signed_in: sign in first' using errcode = '42501';
  end if;
  if not public.is_mentor() then
    raise exception 'not_on_roster: this account is not an active mentor'
      using errcode = '42501';
  end if;

  if now() > public.cutoff_at(v_today) then
    raise exception 'past_cutoff: the desk is closed for today - clocking in now would not count'
      using errcode = '22023';
  end if;

  select c.in_code into v_code from public.daily_codes c where c.on_date = v_today;
  if v_code is null then
    raise exception 'no_code_today: no codes have been posted for today yet - ask an officer'
      using errcode = '22023';
  end if;

  -- Digits only, so spaces and dashes typed on a phone still match.
  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') is distinct from btrim(v_code::text) then
    raise exception 'bad_code: that is not today''s sign-in code' using errcode = '22023';
  end if;

  -- A session left open from an earlier day is settled (and, being past
  -- its own cutoff, voided) rather than blocking today's clock-in forever.
  select * into v_open from public.sessions
   where user_id = v_uid and clock_out_at is null;

  if found then
    if v_open.on_date < v_today then
      perform public.settle_session(v_open.id, true);
    else
      raise exception 'already_clocked_in: you are already clocked in - clock out first'
        using errcode = '22023';
    end if;
  end if;

  insert into public.sessions (user_id, on_date, clock_in_at)
  values (v_uid, v_today, now())
  returning * into v_row;

  return v_row;
end;
$fn$;

-- ---------------------------------------------------------------------
-- 7. clock_out — now takes the OUT code. Signature changed, so the old
--    one-argument version has to go first.
-- ---------------------------------------------------------------------
drop function if exists public.clock_out(text);

create or replace function public.clock_out(p_code text, p_note text default null)
returns public.sessions
language plpgsql security definer set search_path = public as $fn$
declare
  v_uid  uuid := auth.uid();
  s      public.sessions%rowtype;
  v_code char(6);
  v_row  public.sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'not_signed_in: sign in first' using errcode = '42501';
  end if;

  select * into s from public.sessions where user_id = v_uid and clock_out_at is null;
  if not found then
    raise exception 'not_clocked_in: you are not clocked in' using errcode = '22023';
  end if;

  -- The out code is read for the session's OWN date, so someone who left a
  -- session open overnight cannot close it with tomorrow's note.
  select c.out_code into v_code from public.daily_codes c where c.on_date = s.on_date;
  if v_code is null then
    raise exception 'no_code_today: no sign-out code was posted for that day - ask an officer'
      using errcode = '22023';
  end if;

  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') is distinct from btrim(v_code::text) then
    raise exception 'bad_code: that is not today''s sign-out code' using errcode = '22023';
  end if;

  v_row := public.settle_session(s.id, false);

  -- NULL means it was under the grace window and has been removed.
  if v_row.id is null then
    return null;
  end if;

  if coalesce(btrim(p_note), '') <> '' then
    update public.sessions set note = btrim(p_note) where id = v_row.id
     returning * into v_row;
  end if;

  return v_row;
end;
$fn$;

-- ---------------------------------------------------------------------
-- 8. Housekeeping: settle every session left open past its cutoff.
--    Called by the officers' Hours tab when it loads, so the log tidies
--    itself without needing pg_cron.
-- ---------------------------------------------------------------------
create or replace function public.close_stale_sessions()
returns integer
language plpgsql security definer set search_path = public as $fn$
declare
  r     record;
  n     integer := 0;
begin
  if not public.is_officer() then
    raise exception 'officers_only' using errcode = '42501';
  end if;

  for r in
    select id from public.sessions
     where clock_out_at is null and now() > public.cutoff_at(on_date)
  loop
    perform public.settle_session(r.id, true);
    n := n + 1;
  end loop;

  return n;
end;
$fn$;
