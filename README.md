# Mentoring Club

A private site for our school's mentoring club: the weekly shift schedule,
notices, and hour tracking that runs off a **QR code and two daily 6-digit
codes** taped to the learning-center wall.

**There is no sign-up form.** Mentors sign in with Google, and only emails
already on the roster are let through — everyone else is rejected by the
database itself.

Static React build → deploys to Cloudflare Pages with no server.

---

## What makes this different from a timesheet

Nobody types an hour. A mentor scans the QR on the wall, types the six digits
from the **sign-in note**, and taps **Clock in**. When they leave they type the
**sign-out code** — a different six digits, on a second note at the desk — and
tap **Clock out**. The server stamps both instants.

- **Two codes, because one is not enough.** A code proves presence: it is on
  paper *inside the room*, so having it means having been there. But a single
  code, read once in the morning, would work from a bedroom that evening. The
  separate sign-out code means being at the desk to finish as well as to start.
- Neither code is **ever sent to a mentor's browser.** `daily_codes` has row
  level security on with **no select policy at all**. The only readers are
  `today_code()`, which checks `is_officer()` itself, and `clock_in()` /
  `clock_out()`, which compare but never return them. There is nothing to find
  in the network tab.
- Both **reset at local midnight** on their own. No cron job to forget — they
  are keyed by date and generated the first time an officer looks.
- Time is credited **generously**: rounded **up** to the nearest 30 minutes.
  35 minutes in the room is a full hour. A few minutes late costs nothing.
- Under 10 minutes logs **nothing** — the mis-tap guard.
- **Clock out before 7:00 PM or the session is worth nothing.** Not capped —
  cancelled. It stays in the log marked *not counted*, so the mentor can see
  why and an officer can correct a genuine case. Forgetting has to cost the
  hour, or people keep forgetting.

Every one of those numbers — the rounding unit, the grace window, the cutoff
time, the absence deadline — is a row in `club_settings`, editable from
**Admin → Settings** without a redeploy.

## Stack

| | |
|---|---|
| App | React 19 + TypeScript + Vite |
| Styling | Tailwind CSS v4 |
| Routing | React Router (hash mode — no server rewrites needed) |
| Backend | Supabase (Google OAuth + Postgres + row level security) |

---

## Setup

### 1. Create the Supabase project

1. Make a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste all of [`supabase/schema.sql`](supabase/schema.sql),
   and run it. It is safe to re-run.

### 2. Turn on Google sign-in

**This is the only step that needs Google Cloud Console.** See
[Doing the Google step off school wifi](#doing-the-google-step-off-school-wifi)
if the console is blocked where you are.

1. Google Cloud Console → **APIs & Services → Credentials** → create an
   **OAuth client ID**, type *Web application*.
2. Authorized redirect URI — exactly this, with your project ref:
   ```
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```
3. Supabase → **Authentication → Providers → Google**: paste the client ID and
   secret, enable it.
4. Supabase → **Authentication → URL Configuration** → **Redirect URLs**: add
   `http://localhost:5174` now, and your live URL once you have one.

### 3. Add yourself to the roster

This is the allowlist. Supabase → **Table Editor → `mentors`** → insert a row:

| column | value |
|---|---|
| `email` | your school Google address |
| `full_name` | your name |
| `grade` | 8–12 |
| `role` | **`admin`** ← so you can see the daily codes |
| `active` | `true` |

An email that is not here **cannot sign in**. Once you're in, add everyone else
from **Admin → Roster** instead of the table editor.

### 4. Run it

```bash
npm install
```

Copy `.env.example` to `.env` and fill in the two values from Supabase →
**Settings → API**:

```bash
cp .env.example .env
```

```bash
npm run dev
```

### 5. Put the poster up

Open **Admin → Daily code**. It shows:

- **The QR target URL** — permanent. Generate a QR from it once, print it,
  laminate it. It never changes.
- **Today's two codes** — the sign-in code goes on a note under the QR by the
  door; the sign-out code goes on a second note at the desk. Those two notes
  are the only thing anyone has to replace each morning.

Either code can be reissued on its own from that tab if it leaks.

---

## Doing the Google step off school wifi

Steps 1, 3, 4 and 5 all work on school wifi — only the Google Cloud Console
part in step 2 is likely blocked. Three ways round it, best first:

1. **Phone hotspot, five minutes.** Google Cloud Console works in a phone
   browser. Create the OAuth client, copy the client ID and secret into
   Supabase, done. This is the whole job — you never have to go back.
2. **Do it at home**, and build everything else in the meantime. The app runs
   fine without it; you just can't sign in yet, and the login page will tell
   you Supabase isn't configured until `.env` is filled in.
3. **Ask whoever runs the school network** to allow `console.cloud.google.com`.
   Slow, but permanent.

**What will *not* work:** reusing Key Club's existing Google OAuth client
as-is. A different Supabase project has a different callback URL, and that URL
has to be added to the client's authorized redirect URIs — which is a console
change. You can reuse the *same client* for both sites, but only by adding the
second callback URL to it, in the console.

The one genuine no-console workaround is putting Mentoring in Key Club's
Supabase project, since that callback URL is already registered. **Don't.**
Both schemas define `profiles`, `posts`, `club_settings`, and a
`handle_new_user` trigger on `auth.users` — there is only one such trigger, so
the two clubs' rosters would have to be merged into a single gate, and the
sites would be coupled forever. A five-minute hotspot beats that.

---

## How the allowlist works

Security lives in the database, not the browser — the anon key is public, so
client-side checks would be theatre.

1. **Signup gate.** `handle_new_user()` fires on insert into `auth.users`. If
   the email is not in `mentors` with `active = true`, it raises, which rolls
   the whole signup back. No account is ever created.
2. **Ongoing access.** Every RLS policy calls `is_mentor()`, which re-joins
   `profiles` to `mentors`. Flip someone's `active` to `false` and their next
   request returns nothing — no redeploy, no cache to bust.
3. **Officer powers.** `is_officer()` gates the daily codes, the rota, and
   correcting hours. `role` is authoritative in `mentors`; changing it there
   syncs to `profiles`, and mentors cannot edit their own role.

---

## The schedule and calling out

Shifts are **weekly and recurring**: one row per mentor per weekday, with a
time and a location. They run forever until an officer pauses or deletes them.

A mentor who can't make one particular date opens **Schedule** and taps
**Can't make it**. That calls `request_absence()`, which refuses if the shift
starts in less than **12 hours** — measured against `now()` *on the server*, so
a phone with its clock wound back gets the same answer as everyone else.

There is deliberately **no insert policy on `absences` for mentors**. The RPC
is the only way in, which is what makes the deadline impossible to route around
from the browser. Officers can override it, and can put someone back on.

Taking a call-out back is subject to the same deadline, so nobody can
un-cancel an hour beforehand and leave the desk uncovered.

---

## Roles

| role | can |
|---|---|
| `mentor` | clock in/out, see the schedule, call out, read notices, edit their own profile |
| `officer` | everything above + see and reissue the daily codes, build the rota, correct hours, manage the roster, write notices |
| `admin` | same as officer (kept as a separate label for the adviser) |

---

## Deploying

The build is static files in `dist/`. Routing is hash-based, so deep links —
including the QR code's `#/clock` — work on any host without rewrite rules.

### Cloudflare Pages

1. **Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git**,
   pick `SsamJjang/mentoring`.
2. Framework preset: **Vite** (or None). Then set:
   - Build command: `npm run build`
   - Output directory: `dist`
3. **Settings → Environment variables**, for *both* Production and Preview:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy. You get `https://mentoring-xxx.pages.dev`.
5. **Then, and this is the step everyone forgets:** add that URL to
   Supabase → **Authentication → URL Configuration → Redirect URLs**, and set
   it as the **Site URL**. Without it, Google sign-in bounces.
6. Paste the same URL into **Admin → Settings → Site URL** so the Daily code
   tab builds the right QR target.

Cloudflare Pages is not blocked the way Google Cloud Console is, so this part
can be done from school.

### GitHub Pages (alternative)

Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as **repository secrets**
(Settings → Secrets and variables → Actions), then enable Pages with source
**GitHub Actions**. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
builds and publishes on every push to `main`.

> Both env vars end up in the shipped JavaScript. That is expected — the anon
> key is designed to be public, and RLS is what protects the data. The daily
> code is *not* one of them and never reaches the browser.

---

## Layout

```
src/
  context/AuthContext.tsx      session, profile, and club settings
  components/Shell.tsx         left rail on desktop, bottom tabs on mobile
  components/admin/            daily code, hours, rota, roster, notices, settings
  lib/schedule.ts              weekday maths, absence deadlines
  lib/format.ts                dates, durations, the hours label
  pages/Clock.tsx              the QR target — code entry and the running clock
supabase/schema.sql            tables, RLS, and the clock/absence RPCs
```
