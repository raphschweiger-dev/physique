# Physique

A muscle-building planner and workout log that runs on your phone like an app. Free, no account, no ads.

## Install

**iPhone:** open **https://raphschweiger-dev.github.io/physique/** in **Safari** → tap Share → **Add to Home Screen**.
Then open it from the home screen and do the setup there. The installed app keeps its own data, separate from Safari.

**Android:** open the link in Chrome → menu (⋮) → **Install app** or **Add to Home screen**.

After the first visit it works offline, so a bad gym connection doesn't matter.

## What it does

- **Learns how fast you recover.** Tap how recovered a muscle feels, from Wrecked to Fresh. The app combines your
  answers with your logged lifts and estimates, muscle by muscle, how many hours you need. It always shows how
  sure it is.
- **Two calibration weeks.** Moderate, steady training plus a one-minute check-in a day. After that the plan is
  rebuilt around your recovery. The learning never stops.
- **Builds your week.** Pick 2–6 days, your weekdays and your session length. The planner fills the week set by set and
  scores it on weekly sets, spacing, recovery and time. You can swap exercises, move them or change their sets.
- **A split made for you, or your own.** By default there is no template: every muscle goes on the days that suit its
  recovery. Or pick one of 27 ready-made splits (push/pull/legs, upper/lower, full body and more), or draw your own by
  ticking muscles per day while the app shows sets, recovery, minutes and score.
- **How often to train a muscle.** Every muscle page answers “can I train it every 2 days?” from your recovery, and lets
  you set 1–6 sessions a week. It also suggests better weekdays when yours sit too close together.
- **Checks the plan.** Which muscles are trained directly, which fall short, which get too much in one session, which
  won't be recovered in time, and whether each day fits.
- **Muscle map.** 22 muscles, front and back, in three views: recovery now or in 1–2 days, sets this week, and how
  fast each muscle recovers.
- **976 exercises.** Machines, cables, barbells, dumbbells, kettlebells, bands, rings and bodyweight, each with a cue, the
  muscles it trains and a rating for muscle growth. Hide what your gym doesn't have, or add your own.
- **Smart rest timer.** 2½–3 minutes for big lifts, about 1½ for the rest. Longer when your reps fall off fast.
- **Progressive overload.** Every exercise shows last time and what to beat today, plus warm-up sets, the plates to
  load, and your own notes such as the seat height.
- **Adjusts slowly.** Your strength trend decides whether a muscle gets more or fewer weekly sets. The app tells you
  every time it changes something.
- **Gym, Home or Anywhere.** Every place trains the same muscles, only the exercises change.
- **Progress.** Strength per muscle and exercise, records, body weight, measurements and a protein target.

## Your data

Everything stays on your phone unless you turn on sync. There is no account.
Use **Settings → Export backup** now and then to keep a copy (e.g. in iCloud Drive) or to move to a new phone.

**Sync across devices (optional):** Settings → *Sync across devices* → **Turn on sync**. Starting sync needs an
invite key from whoever shared the app with you; you then get a private 20-character sync code. On your other
phone, tablet or computer choose **I have a code** (or, on a fresh install, *I already use Physique on another
device*) and enter it. From then on your devices stay in sync on their own, and the app still works offline.
Your log is then stored online under that code, so anyone who knows the code can see and change it. Keep it
private. *Manage…* lets you switch codes, make a new code if yours got out, turn sync off, or delete the online copy.

## The science behind it

The app has a **Science** page (Settings → The science) with 24 questions, plain answers, a grade for how solid the evidence
is, and 65 linked studies. In short:

| Question | Answer | Main sources |
|---|---|---|
| Sets per week | 10–20 hard sets per muscle, helpers count ½ | Pelland 2026, ACSM 2026 |
| Sets per exercise | 2–4 all work, up to about 11 per muscle and session | Krieger 2010, Remmert 2026 |
| Range of motion | full reps; long partials equal them, short partials are probably a bit worse | Gschneidner 2025, Wolf 2025, Strey 2026 |
| Effort | 1–2 reps short of failure | Refalo 2024, Robinson 2024 |
| Rest | 1½–2 min for small exercises, 2½–3 for big lifts | Singer 2024, Rosa 2023 |
| Frequency | whatever fits your sets, usually twice or more; little effect of its own | Pelland 2026 |
| Split | they all work with the same weekly sets | Ramos-Campo 2024 |
| Easy weeks | only when your log calls for one | Coleman 2024 |

Where no study gives a number, the page says that it is the app's own rule.

### The split made for you

The planner first fills every ready-made split for your number of days. From the best three and from an empty week it then
searches on its own: it moves exercises, or half their sets, to other days and swaps them between days as long as the score
rises. So its score is never below the best ready-made split for you. Don't expect a big jump: across 96 simulated lifters
it gained 0.15 of 100 points on average and 1.4 at most, because the best ready-made split is usually close to ideal
already. What it adds is freedom: ask for a number of sessions for a muscle, and the search builds the week around the days
that leave it most recovered. No ready-made split can do that.

### The recovery model

A session with *n* hard sets lowers a muscle's readiness, which then comes back exponentially. Two numbers are personal
for each muscle: how hard a set hits it and how fast it comes back. They are fitted with Bayesian grids. The start is a
typical value from the literature, your own average across muscles is learned along the way, and answers count as
bands ("Almost" is not exactly 80%). It also learns if you never answer "Fresh". Lifts count as evidence too: weaker
than expected means less recovered.

Tested on simulated lifters whose true recovery is known (`tests/sim.js`):

| Data | Average error cut, against typical values | True value inside the shown range |
|---|---|---|
| 2 weeks, daily check-in | 40% | 83% |
| 2 weeks, only before workouts | 17% | 84% |
| 6 weeks, daily check-in | 62% | 84% |

The ranges are meant to hold the true value 80% of the time. This shows the method works if people recover roughly like the
model assumes. It is not a trial on real people, and better recovery estimates have not been shown to build more muscle.

## For developers

Plain HTML, CSS and JavaScript with no build step. Serve the folder with any static web server.
When you change files, bump `VERSION` in `sw.js` so installed copies pick up the update. New files also go into its
`ASSETS` list.

Run the tests with `npm test` (Node 22 or newer, nothing to install).

| File | What's in it |
|---|---|
| `js/data.js` | muscles, movements, splits, starting values |
| `js/exercises/`, `js/library.js` | the exercise library and search |
| `js/recovery.js` | the recovery model |
| `js/planner.js` | plan builder and plan check |
| `js/engine.js` | workouts, progression, rest, weekly review |
| `js/science.js` | the questions and studies |
| `js/views/`, `js/app.js` | screens and actions |

The muscle map drawings are adapted from an MIT-licensed project, see `js/anatomy.LICENSE.txt`.

Sync uses Firestore's REST API. To run your own: create a free Firebase project with a Firestore
database, publish `firestore.rules` with your own invite key in place of `YOURINVITEKEY` (in the
Firebase console only; never commit it), and put the project's `projectId` and web `apiKey` into
`js/sync-config.js`. With those left empty, the sync option stays hidden.
