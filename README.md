# Daywell

A habit tracker that makes room for real life.

## Current milestone: Part 10.1 - Optional Gemini weekly reports

The website now connects to the Express/PostgreSQL backend. Use **Sign in**
to create an account or return to an existing one. Browser-only habits and
account habits remain separate; signing in never uploads or merges local data.

- Create an account, sign in, retain a cookie session, and log out.
- Save signed-in habits and progress in PostgreSQL, separately for each account.
- Create and edit daily or selected-weekday habits with names, descriptions, categories, icons,
  colours, and a Morning, Afternoon, Evening, or Night preference.
- Choose flexible goals such as three completed days per week, with separate weekly progress.
- Choose from 12 icons, including skincare, exercise, sleep, meals, music,
  and self-care.
- Manage active and archived habits under My habits; restore archived habits.
- Plan dated pauses, resume automatically, and keep paused dates in history.
- Permanently delete a habit only after confirmation.
- Save habits in this browser so changes survive refreshes.
- Check off today's habits, undo a completion, and see the daily progress ring.
- Track quantities with a normal target and an optional smaller busy-day target.
- Record and correct today's total, including decimal quantities.
- See partial progress, busy-day achievements, and full completion separately.
- Show only today's scheduled habits in Today and its daily progress ring.
- Review a Monday-to-Sunday weekly grid and navigate earlier weeks.
- View current and longest streaks together on the Insights page.
- Explore a 90-day heatmap, completed-week comparisons, and category/per-habit summaries.
- Review the past seven days, write an optional private note, and confirm one routine adjustment.
- Optionally preview aggregate counts and consent to an Account-only Gemini reflection.
- Correct past check-offs and quantity totals without recording future dates.
- See a weekly summary of full, busy-day, partial, and unrecorded progress.
- Keep dated check-in history separately from habit definitions.
- Automatically show a fresh day at local midnight or when returning to the app.
- View a separate sample day with a sample progress ring and time-of-day filters.
- Desktop sidebar and mobile bottom navigation.

AI never runs automatically and is disabled unless a server-side key is configured.
Browser records are not automatically uploaded. Sample-day check-ins stay read-only.
Time-of-day preferences are organisational labels, not completion deadlines.
Any habit scheduled today can be completed at any time during the local day.
Browser-only mode uses the browser's time zone. Signup stores that zone with
the account; signed-in tracking keeps the account's zone even when opened
from a browser in another zone. Both modes also support time-zone settings.

### Time-zone settings

Use the globe button, **Time-zone settings**, to choose a tracking zone.
Select **Preview change** to review the old and new dates, then confirm to
apply it immediately. Today, midnight, and the current week follow that zone.

Browser-only mode defaults to the device zone and can save an override or
return to Automatic. Account settings persist across devices, independently
of browser-only preferences. Signup captures the device zone, not a local override.

Existing check-in, creation, schedule, pause, and quantity snapshot dates never
move. Moving backward can leave retained records ahead of the new today;
those dates remain saved and read-only until they arrive.

Other account tabs hide stale screens after a settings change. If a settings
response is uncertain, reconnect to read the saved setting rather than
automatically repeating the write.

### Streaks and Insights

Open **Insights** in the sidebar or mobile navigation. Each habit has a current
streak and historical best; archived habits remain visible.

Daily/weekday streaks count consecutive fully completed scheduled days.
Flexible goals count consecutive successful Monday-to-Sunday weeks, using
the dated goal and existing short-week rules. Each completed date counts once.
Quantity completions use the target snapshot saved with the record; busy-day
and partial results do not count as full completions.

Unscheduled, paused, and archived dates neither grow nor break a streak.
An unfinished today or current week does not break the existing run until
that period ends. Meeting the current goal can extend the streak immediately.
Switching between daily/weekday and weekly tracking starts a new run, while
historical bests remain separate in days and weeks. Editing weekdays or the
weekly goal within the same schedule type does not itself reset the run.

Corrections, pauses, schedule history, and time-zone changes recalculate the
statistics without rewriting records. Future-relative records are excluded.
Accounts calculate streaks on the server from complete owned history, not
just the weeks loaded in the browser. Account history is not copied into
localStorage. Loading/errors do not masquerade as zero streaks.

The same consolidated page contains a selectable 90-day heatmap, two completed
calendar weeks side by side, and category/per-habit summaries. Fixed-day
opportunities and flexible weekly goals use separate denominators. Flexible
heatmap dots are recorded completions, not daily requirements; green shading
uses only the fixed-day full-target rate. Today is open;
only closed, unrecorded fixed-day opportunities are labelled unrecorded.
Busy-day and partial results remain visible separately.

Comparisons exclude the unfinished current week and show insufficient-data
messages when either completed week has no relevant opportunities. Long-range
weekly rates include only finished calendar weeks wholly inside the 90-day
window. Category grouping uses current categories, with historical schedule
and target rules retained.

### Weekly reset

Open **Weekly reset** to review the last seven tracking dates, including today
clearly marked in progress. Flexible goals are shown separately for the current
Monday-to-Sunday week, rather than inventing rolling seven-day requirements.

Write an optional note of up to 1000 characters. Keep the routine unchanged or
choose one active habit and adjust its quantity targets, weekly goal, or fixed
weekdays. Preview the note, old/new values, and effective date, then explicitly
confirm. Existing prospective rules still apply; history is not rewritten.
To change between fixed and flexible schedule types, use the normal habit editor.

Each calendar week has one editable saved reset. Editing a note does not
reapply its previously confirmed adjustment. Up to 12 other saved weeks are
shown read-only; older saved records remain stored. A new week starts a fresh
review. Time-zone changes never relabel saved review dates.

Notes belong only to the selected storage mode and are not uploaded from
Browser-only mode or sent to AI. A browser save writes the note and habit
adjustment in one atomic tracker snapshot. An account save commits them in one
database transaction, with both review and habit revision guards. Failed or
stale saves cannot leave a partial adjustment; uncertain account responses
require an explicit refresh, never an automatic retry. Saved review notes and
adjustment descriptions remain independent of later habit deletion.

### Optional Gemini report

The **Weekly reset** page includes an optional Account-only report. Browser-only
records never leave the browser. The ordinary weekly reset, notes, and tracking
remain usable when Gemini is disabled or fails.

Select **Preview Gemini report** to see the exact aggregate-count payload,
then explicitly consent and select **Generate Gemini report**. The server
recalculates the counts and rejects stale previews before contacting Google.
Only fixed-day totals, flexible recorded-date totals, and current-calendar-week
goal totals are sent. Habit names, descriptions, notes, email, IDs, dates, time
zone, and individual check-ins are excluded.

The model supplies qualitative commentary, not authoritative statistics.
Responses must pass a bounded structured-output schema; numerical commentary,
blocked/truncated responses, and malformed output are rejected. Text is
displayed as plain text, never executable markup. AI can still be inaccurate.
Reports are read-only and temporary: no habit adjustment, saved review, or
browser-storage entry is created. Reloading or leaving the page discards them.
Use the normal reset preview and confirmation to make your own adjustment.

There are at most three attempts per account per hour and one concurrent
generation per account, enforced in memory by this single API process.
Timeouts, invalid/stale attempts, and provider failures can consume an attempt.
Provider calls have an eight-second timeout and no automatic retry.
Closing the page or timing out does not guarantee cancellation of provider
usage. Google may charge for generation; data handling depends on the API
plan, and free-tier inputs may be used to improve Google's products.
Review the [Google API terms](https://aistudio.google.com/docs/terms).

To enable generation, privately set `GEMINI_API_KEY` in the API process
environment or an ignored `.env` file, then restart the API. Do not paste the
key into chat, commit it, or use a `VITE_` variable. Both API launchers support
these optional settings; the local PostgreSQL launcher still uses its existing
private development database configuration.

```dotenv
GEMINI_API_KEY="your-private-server-key"
GEMINI_MODEL="gemini-3.8-flash"
```

Leave the key blank to keep generation disabled. The official `@google/genai`
SDK is server-only. Automated checks use a controlled local SDK transport and
an injected test reporter, never a real key or external generation request.
Live Google generation has not been verified without a configured key.
The habit-suggestion wizard is a separate, not-yet-implemented checkpoint.

### Accounts and browser-only mode

The top bar identifies **Browser-only** or **Account** storage. A new account
starts empty. Existing browser-only records reappear after logout; there is no
import or automatic local-data transition.

Account saves wait for confirmation from the server. Loading, failed saves,
expired sessions, and stale edits have explicit states. **Refresh account**
reloads saved data; it does not automatically retry a write that might already
have succeeded. Older weekly check-ins load as you navigate, rather than
downloading every year of history at startup.

Account records and tokens are never put in localStorage. Logout or an account
change hides account data in other open tabs. Expired sessions do not silently
switch an edit to browser-only storage. If session verification is unavailable,
retry the connection or explicitly choose Browser-only mode.

This is still a local development app: database storage is on the computer
running the backend, not a deployed cloud backup.

### Quantity tracking

Choose **Quantity target** when creating a habit, then enter a unit such as
pages, minutes, or km and a positive normal target. An optional busy-day target
must be positive and smaller than the normal target.

Use **Log** or **Update** to enter today's total, not an amount to add. For a
20-page target with a 5-page busy-day target, recording 8 pages counts as a
busy-day achievement, not full completion. The daily ring counts full targets
only. Totals can exceed the normal target; entering 0 clears today's record.

Tracking type and quantity units remain editable until the first saved check-in. For habits with check-in
history, tracking type and unit are fixed, and target edits take effect the next
local day. Each quantity record keeps the targets that applied to it, so later
edits do not rewrite recorded progress. Names and appearance remain editable.

### Schedules and weekly view

Select one or more days under **Repeat on** in the habit editor. Selecting all
seven days makes a daily habit. Today and its ring include only active habits
scheduled for the current local day, excluding flexible weekly habits.
My habits still shows your entire routine.

Alternatively, choose **Flexible days per week** under **Schedule type** and
set a whole-number goal from 1 to 7. Complete the habit on any days in the
Monday-to-Sunday week. Today shows these habits separately, outside the daily
ring; Week shows a separate **Flexible weekly goals** summary. Empty flexible
days are opportunities, not missed daily requirements.

Each fully completed date counts once. Quantity habits still have a per-day
normal target; busy-day wins and partial totals do not earn a full weekly day.
Extra completed days are allowed after reaching the goal. The first shortened
week is capped by its eligible calendar days: creating a three-day goal on
Sunday gives a one-day goal, then three days from Monday. Goals do not shrink
simply because unrecorded days have passed. Archive gaps exclude unavailable
days while retaining earlier records.

Edits involving a weekly schedule, including switching to or from one, start
**next Monday**, even when editing on a Monday. The editor shows the effective
date and preloads pending changes; metadata edits preserve them. Earlier weeks
keep their original rules, and past check-ins remain correctable.

Open **Week** to review Monday through Sunday. Previous/next controls navigate
between the earliest tracked week and the current week; **This week** returns to
the current week. The grid scrolls horizontally on phones without widening the
page. Select an eligible past or current cell to add, correct, or clear a
check-in. Quantity entries use that date's targets, not today's targets.
Future cells, unscheduled days, and dates before a habit's start are read-only.
Existing records remain available even if the habit is subsequently archived.

Fixed-day weekly totals include scheduled opportunities and retained records through
today, not future dates. Busy-day wins and partial progress do not count as
full completions. "Not recorded" can include today's unfinished habits; it does
not mean today has already been missed.

New habits start on their creation date. Fixed-weekday-only schedule changes for habits with
earlier tracking days or saved check-ins begin tomorrow. A new habit without
check-ins can still have its initial fixed-weekday schedule adjusted immediately. Archiving
stops unrecorded expectations from that date; restoring resumes tracking
without filling the archived gap. Earlier check-ins and schedules are retained.

### Planned pauses

Open **My habits** and choose the calendar/clock button (**Manage pauses**) on
a habit. Set **Pause from** and **Through (last paused day)**; both dates are
included. The habit follows its usual schedule again after the end date,
unless another planned pause applies.

Daily and selected-weekday pauses start tomorrow or later. Flexible weekly
habits pause for complete Monday-to-Sunday weeks, starting next Monday or later.
These rules keep today's progress and earlier opportunities unchanged.

Today omits paused habits from due check-ins and shows a notice linking to
My habits. Habit cards show current or upcoming pauses. Week labels the dates
**Paused**, excludes them from success/failure totals, and labels a paused
weekly goal **Paused this week; no goal due**, rather than a failed goal.
Pauses do not create completions.

Cancel an upcoming pause, or end an ongoing one prospectively: tomorrow for
daily/weekday breaks, next Monday for breaks touching weekly schedules.
Already paused dates remain in history and cannot be removed retroactively.
Overlapping ranges are rejected. Schedule conversions that would leave a
partial weekly pause are also rejected; cancel or adjust the future pause first.
Archiving retains pauses, and restoring still respects any current break.
Restore an archived habit before planning another pause.

Pauses work in Browser-only and Account modes. Existing check-in records and
quantity snapshots are retained; account pause writes have the same ownership
and stale-revision protections as other habit changes.

### Browser-only storage and privacy

In Browser-only mode, habits and a separate list of dated check-ins are saved together under
`daywell.habits.v1` in localStorage for the current site origin. Existing Part 2
habits load with empty check-in history. Archiving preserves history; deletion
removes the habit and its check-ins in one save.

Existing habits receive a saved tracking start and default daily schedule.
The start is their earliest existing check-in, or the upgrade date when there
is no history. Older creation/archive dates were not recorded and cannot be
reconstructed. If this upgrade cannot be saved, the original records remain
untouched and the app asks you to enable storage or free space before reloading.

These records are not encrypted, private from other people using the same browser
profile, synchronised between devices, or backed up. Avoid sensitive information.
Clearing browser/site data removes them. Different hosts or ports have separate
storage.

Sample habits are never added to your saved habits. Failed saves show an error
instead of claiming success. Unreadable records are not silently overwritten;
the app explains how to clear site data if you choose to start fresh.
If another tab has saved newer records, stale saves are refused with a request
to reload. This local prototype is not a multi-device synchronisation system.

## Run locally

Requires Node.js 22.12+ on the Node 22 release line, or a newer Node version
supported by Vite, and npm.

```powershell
cd project
npm install
npm run dev:local-api
```

Leave that terminal running. In a second terminal in the project directory:

```powershell
npm run dev -- --port 5173 --strictPort
```

Open **http://localhost:5173**. The first command starts a development-only
PostgreSQL database on an available loopback port and the API on port 3001. It applies
migrations and generates private development credentials under the ignored
`.local-data/development` directory; it does not install a system service or
use an external `DATABASE_URL`. Subsequent starts reuse that database and
session secret. No `.env` is needed for this option.

Keep `.local-data` private and do not delete the development folder if you want
to retain account records. Stop the API and frontend terminals with Ctrl+C.
Browser-only mode remains usable without the API through the explicit
Browser-only choice on the connection screen.

If you use `http://127.0.0.1:5173` instead of `localhost`, set
`$env:APP_ORIGIN = 'http://127.0.0.1:5173'` in the API terminal before starting it.
The origins must match exactly. The Vite dev server proxies `/api` to the local
API, keeping browser cookies on the frontend's origin.

## Database foundation

The Prisma schema defines users, sessions, habits, daily check-ins, planned
pauses, weekly resets, and dated schedule, target, and archive changes. Check-in, pause, and review dates use PostgreSQL `DATE`;
account/session timestamps use time-zone-aware timestamps. Quantities use
finite double-precision numbers, matching the JavaScript prototype.

Database constraints reject duplicate habit/date check-ins, invalid targets,
empty/duplicate weekday selections, and mismatched check-in ownership or
tracking type. Quantity records retain their original unit and target snapshot;
amounts remain editable. Foreign keys remove dependent history when its habit
is deleted, and user deletion removes that user's records.

The API checks the signed-in account on every habit/history request. Database
relationships provide an additional integrity layer, not a replacement for
authorization. A persisted habit revision also prevents stale API edits.

### Test without installing PostgreSQL

```powershell
npm run test:db
```

This generates Prisma Client and starts an isolated PostgreSQL 18 instance on
an available loopback port using the development-only `embedded-postgres`
package. It does not use your configured `DATABASE_URL`, install a system
service, or upload data. The tests apply the committed migrations, verify an
actual database restart, and stop/remove their own database afterward.
Temporary test data lives under the ignored `.local-data` directory.
Run as a normal non-root user; the tests do not create operating-system users.

### Alternative: configure your own PostgreSQL database

Create an empty PostgreSQL database for Daywell. Copy `.env.example` to `.env`
if that file does not already exist, then replace the connection placeholders
with your own database details. Do not put database credentials in a `VITE_`
variable; those variables can be exposed to the browser.

```powershell
npm run db:validate
npm run db:generate
npm run db:migrate
```

`db:migrate` applies committed migrations to the configured database. Keep `.env`
private; only the placeholder `.env.example` belongs in git. Use migrations,
not `prisma db push`: the second migration contains SQL checks and history
triggers that cannot be expressed in the Prisma schema alone.

## Account and habit API

For the manually configured PostgreSQL option, set these other placeholders
in `.env` after applying migrations. The local launcher above manages its own
private configuration instead.

- `SESSION_SECRET`: 32 random bytes represented as 64 hexadecimal characters.
- `APP_ORIGIN`: the exact frontend origin, such as `http://localhost:5173`,
  without a trailing slash. Match the address you actually use in the browser.
- `API_PORT`: defaults to `3001`.

To generate your own session secret locally:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep its output in your private `.env`, never in a `VITE_` variable, source file,
or commit. Changing the secret signs out existing sessions.

```powershell
npm run dev:api
```

The API listens on `127.0.0.1:3001`; `npm run start:api` runs without watching
files. `GET /api/health` verifies database connectivity. API tests work without
configuring a permanent database:

```powershell
npm run test:api
```

These tests use their own PostgreSQL instance and temporary accounts, including
two-account isolation, session expiry/revocation, concurrent edits, history,
time zones, and the actual server entrypoint. They do not use your `.env`
database or modify browser records.

### Routes and request format

All responses use JSON except successful logout/deletion, which return `204`.
Account responses contain only the user's ID, email, and time zone.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check database readiness |
| GET | `/api/insights/streaks` | Read current and longest owned-habit streaks in the account calendar |
| GET | `/api/insights` | Read streaks, the 90-day heatmap, comparisons, and summaries |
| GET | `/api/weekly-reset` | Read the seven-day review, current saved reset, and recent history |
| PUT | `/api/weekly-reset` | Atomically save a dated weekly note and optional confirmed adjustment |
| POST | `/api/ai/weekly-report` | Generate an optional read-only report from verified counts, with explicit consent |
| POST | `/api/auth/signup` | Create an account and session |
| POST | `/api/auth/login` | Start another session |
| GET | `/api/auth/me` | Read the signed-in account |
| PATCH | `/api/auth/settings` | Change the account time zone with `{ "timeZone": "...", "expectedTimeZone": "..." }` |
| POST | `/api/auth/logout` | Revoke the current session |
| GET / POST | `/api/habits` | List or create owned habits |
| GET / PATCH / DELETE | `/api/habits/:id` | Read, edit, or delete an owned habit |
| PATCH | `/api/habits/:id/archive` | Archive or restore with `{ "archived": true/false }` |
| POST | `/api/habits/:id/pauses` | Plan a prospective `{ "startDate": "...", "endDate": "..." }` pause |
| PATCH | `/api/habits/:id/pauses/:startDate` | Cancel a future pause or end an ongoing pause prospectively; body `{}` |
| GET | `/api/check-ins?from=YYYY-MM-DD&to=YYYY-MM-DD` | Read owned dated records |
| PUT | `/api/habits/:id/check-ins/:date` | Set or clear that date's progress |

Signup accepts `{ email, password, timeZone }`; time zone defaults to `UTC`.
Login accepts `{ email, password }`, and logout accepts `{}`. Passwords require
at least 12 characters and at most 72 UTF-8 bytes; they are not trimmed.
Email addresses are normalized. Supply an IANA zone such as `Asia/Kolkata`,
not a fixed UTC offset.

Settings updates compare `expectedTimeZone` atomically; stale settings return
`409` with code `TIME_ZONE_CHANGED`. Calendar writes lock the account calendar
before the habit so an in-flight write cannot use a superseded zone.
The frontend also sends `X-Daywell-Time-Zone` on protected calendar requests;
a mismatched supplied zone returns the same conflict. The header is optional
for API clients, while the expected zone is required for settings updates.

A minimal new habit is `{ "name": "Read a book" }`. Optional appearance,
tracking, and weekday fields use the frontend's values. Quantity habits require
`tracking: "quantity"`, a unit, and a positive target; `busyDayTarget` is optional.
IDs, ownership, revisions, start dates, and rule histories are server-managed.
Unexpected request fields are rejected.

Check-offs use `{ "completed": true }` or `false`. Quantities use
`{ "amount": 8.5 }`, meaning the absolute total, not an increment; zero clears
the record. Calendar dates follow the account's time zone. Future dates and new
records on unscheduled/pre-creation dates are rejected. Existing records remain
correctable after archival, and quantity corrections retain their snapshots.
Quantity target and fixed-weekday-only schedule edits preserve the frontend's
next-day rules; changes involving weekly schedules start next Monday.
Set `weeklyTarget` to an integer from 1 to 7 for a flexible habit, or `null` for
fixed weekdays. Flexible habits must allow all seven weekdays. Setting a
non-null weekly target by PATCH selects all seven days when no weekday list is supplied.

Habit responses contain `{ habit }`, a `revision`, and an `ETag` such as `"0"`.
Send `If-Match: "0"` when patching, archiving, deleting, checking in, or planning/ending pauses for that habit.
Missing revisions return `428`; stale revisions return `412` and require a
reload. Check-in responses contain both `{ habit, checkIn }`, with the updated
revision. Transactions serialize changes to the same habit.
The `hasHistory` flag covers all check-ins, including weeks not currently loaded
in the browser, so tracking type and unit stay locked when appropriate.

Lists accept `offset` and `limit` (default 100, maximum 500) and return `hasMore`
and `nextOffset`. Check-in reads require ordered `from`/`to` dates at most 366
days apart. Fetch subsequent pages when `hasMore` is true.

Streak insights return `{ date, streaks }`, including each habit's current
count/unit, separate longest day/week runs, and an opportunity-history flag.
The read uses a consistent database snapshot and account-calendar guard;
it includes archived habits and excludes future check-ins. No migration or
additional stored analytics counters are required.

Full insights use the same consistent account snapshot. Weekly-reset writes
accept `{ date, expectedRevision, note, adjustment }`. `date` must be the current
account date; `expectedRevision` is `null` for a new review or the saved review's
integer revision. Use `adjustment: null` for no additional habit change.
Otherwise send `{ habitId, revision, kind, ...values }`, where `kind` is
`quantity` (`target`, nullable `busyDayTarget`), `weekly` (`weeklyTarget`), or
`weekdays` (`weekdays`). Unknown fields are rejected. Stale reviews/habits
return `412`; a changed preview date returns `409` / `CALENDAR_CHANGED`.
The sixth migration adds the owner-scoped WeeklyReset table and dated uniqueness
constraints without replacing existing habits or records.

### Sessions and local deployment boundaries

Passwords are stored as bcrypt hashes. Seven-day signed session tokens are sent
only in an HTTP-only, SameSite=Lax cookie scoped to `/api`; the database stores
a token hash, expiry, and revocation. Protected requests verify both the signed
token and its database session. Logout invalidates replay of that session, not
other devices' sessions.

Requests that change data require the configured `Origin`, and POST/PATCH/PUT
also require `Content-Type: application/json`. Cross-site browser writes are
rejected. Browser clients must send credentials; use the same host for frontend
and API, even when their development ports differ. `localhost` and `127.0.0.1`
are different hosts. The frontend uses relative `/api` URLs through the Vite
proxy. It also sends `X-Daywell-Account` on protected data requests; a mismatch
returns `409` with code `ACCOUNT_CHANGED`, preventing an old tab from creating
records in a newly signed-in account.

Login/signup share a limit of 10 attempts per IP per 15 minutes; the API limit
is 300 requests per IP per 15 minutes. JSON bodies are limited to 16 KB.
Responses are not cached, and unexpected errors do not expose database details.

This is a local full-stack milestone, not a production deployment. Rate limits
use process-local memory and reset on restart. Before public hosting, configure
HTTPS, explicitly trusted proxy addresses, a shared rate-limit store when
running multiple instances, and expired-session cleanup. Set
`NODE_ENV=production` for Secure cookies and HTTPS-only frontend origins;
secrets have no development fallback. The API currently binds only to loopback.

The Part 10.1 dependency audit reports four high-severity entries in the
existing Prisma 7.10.1 dependency chain: `effect`, `mysql2`, and their affected
parents. No finding was attributed to the new Gemini SDK. These dependencies
are also reachable through Prisma Client's dependency tree, so this is not a
claim of a clean production audit. Resolve compatible fixes before public
deployment; the audit's suggested major Prisma downgrade was not applied.

## Checks

```powershell
npm run lint
npm run build
npm run db:validate
npm run test:db
npm run test:api
npm run test:rules
npx playwright install chromium
npm test
```

Browser tests start and stop their own frontend on port 4175, API on port 4176,
and isolated temporary PostgreSQL database. They never use development-account
records. The browser test harness raises request limits for its many isolated
test accounts; API tests still verify the normal production-default limits.
They check desktop/mobile rendering, filters, habit creation and editing, archiving,
restoring, deletion confirmation, validation, storage failures, and persistence.
Daily tracking checks also cover undo, old saved habits, midnight rollover,
time zones ahead of and behind UTC, and daylight-saving transitions.
Quantity checks cover decimal totals, busy-day thresholds, corrections, target
history, next-day edits, invalid records, and stale progress forms at midnight.
Week checks cover weekday filtering, historical corrections, schedule edits,
archive gaps, migration failures, future-date guards, year boundaries,
daylight-saving weeks, and mobile grid scrolling.
Flexible-goal checks cover first-week caps, Monday resets and edits, extra days,
pending changes, historical corrections, per-day quantity credit, daily-ring
separation, invalid saved rules, and the repeated daylight-saving hour.
`test:rules` also exercises calendar rules and archived weekly opportunities
without starting a database.
Pause checks cover automatic and early resumption, prospective date limits,
full-week breaks, cancellation, overlap rejection, schedule conversions, stale
writes, failed browser saves, invalid saved history, midnight, account time
zones, daylight-saving dates, database restart persistence, and cascading deletion.
Account checks cover signup/login/logout, separate browser/account storage,
two-account isolation, database-backed edits and progress, cookie-only sessions,
cross-tab logout, expiry, failed saves, stale revisions, paginated lists,
on-demand historical weeks, and account-time-zone tracking on desktop/mobile.
Time-zone settings checks cover preview/confirmation, immutable dated history,
independent browser/account preferences, stale tabs, concurrent calendar writes,
uncertain responses, midnight, daylight-saving changes, and restart persistence.
Streak checks cover day/week conversions, paused and archived gaps, quantity
snapshots, short weeks, changing weekly goals, corrections, future-date
exclusion, midnight, year/daylight-saving boundaries, complete account history,
owner/calendar guards, failed reads, retries, and narrow-screen rendering.
Insights/reset checks also cover 90-day cells, separate daily/weekly summaries,
insufficient comparisons, private notes, preview-only edits, atomic saves,
revision conflicts, concurrent confirmations, failed/uncertain writes,
week rollover, retained review dates, and actual database-restart persistence.

To preview the production build:

```powershell
npm run preview
```

## Project structure

- `src/App.jsx`: screen layout and small UI components.
- `src/components/`: habit cards, habit/progress forms, and native dialogs.
- `src/hooks/useHabits.js`: habit/check-in storage and save-error handling.
- `src/hooks/useSession.js`: cookie-session checks, account changes, and logout.
- `src/hooks/useAccountHabits.js`: API-backed habits, weekly loading, and save errors.
- `src/hooks/useToday.js`: local-day rollover and resume handling.
- `src/utils/dates.js`: local calendar-date helpers.
- `src/utils/habitProgress.js`: quantity progress and dated target rules.
- `src/utils/schedules.js`: weekday schedules, archive dates, and storage upgrades.
- `src/utils/pauses.js`: prospective pause ranges and early-resumption rules.
- `src/utils/weeklyProgress.js`: weekly cells and summary calculations.
- `src/utils/streaks.js`: shared daily/weekly streak rules and historical bests.
- `src/utils/insights.js`: shared heatmaps, comparisons, and seven-day summaries.
- `src/utils/weeklyReset.js`: prospective adjustment previews and saved-review validation.
- `src/utils/api.js`: credentialed JSON requests and list pagination.
- `src/data/habitOptions.js`: shared form options and validation.
- `src/data/sampleHabits.js`: sample content only.
- `src/index.css`: Tailwind entry point and responsive styles.
- `tests/`: browser tests for the preview, habit management, daily and weekly tracking.
- `prisma/schema.prisma`: PostgreSQL tables and Prisma relationships.
- `prisma/migrations/`: versioned SQL migrations and database constraints.
- `prisma.config.js`: server-side Prisma CLI configuration.
- `server/db.js`: Prisma/PostgreSQL client factory; not imported by the frontend.
- `server/app.js`: Express middleware, origin checks, and error responses.
- `server/auth.js`: signup/login, password hashing, and cookie sessions.
- `server/habits.js`: owned habit/check-in routes and transactional edits.
- `server/validation.js`: strict request schemas and revision checks.
- `server/dates.js`: account-time-zone dates and PostgreSQL date conversion.
- `server/index.js`: API startup, configuration, and shutdown.
- `server/dev.js`: optional persistent local PostgreSQL/API launcher.
- `server/tests/`: isolated database and HTTP API integration tests.

React, JavaScript, Vite, Tailwind CSS, and Lucide icons are used for this
frontend. The backend uses Express, PostgreSQL, Prisma, Zod, bcrypt, and signed
cookie sessions. Gemini and public deployment come later.