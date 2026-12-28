# Working on this project

For coding agents, and for anyone else who changes the code. [README.md](README.md) explains what the map does and how
to use it. [REQUIREMENTS.md](REQUIREMENTS.md) says what it has to do.

## Keep REQUIREMENTS.md up to date

`REQUIREMENTS.md` is the living list of what the owner wants. Whenever a message adds, changes or drops a
requirement, update it in the same turn as the work, without being asked:

- **New:** add a row to the section it fits, with the next free number and today's date. Start a section if none fits.
  Write what is wanted, not how it is built. If it is only an idea or a question, ask before you list it.
- **Changed:** edit the row and keep its number. Say in *Changes* what it was before.
- **Dropped:** set the status to *Dropped* and give the reason. Never delete a row or use its number again.
- **Status:** *Built* only once the tests pass. *Check on a phone* if GPS, compass, battery or installing is
  part of it, until the owner says that it worked on a real one.
- **Choices you made yourself** go under *Decided while building*, not in the tables.
- Change *Last updated*, and add a line to *Changes*.

End your reply with the numbers that you added or changed. The repository is public: no names, addresses, positions
or other personal details in the document.

## Every update gets a version

With every change that people can notice, in the same turn:

1. Raise the version in `settings.js` by major.minor.patch. `CHANGELOG.md` says what each part means.
2. Put the same version and today's date at the top of `CHANGELOG.md`, with what changed, in words for riders.

`npm test` fails if the two numbers differ.

## Keep the other documents true

Change the README in the same turn if people use something differently now, and this file if the work itself changes.

## On this computer first

Nothing goes to AWS, not even to a test site, until the owner says that it is ready. Pushing to GitHub and opening pull
requests also wait for the owner.

The repository is public, and so is the email address in a commit. Use the GitHub no-reply address of earlier commits.

## How it is built

Plain HTML, CSS and JavaScript, with no build step, no framework and no API key. MapLibre is in `vendor/`. The files
are ordinary scripts that share `window`, and `load.js` has their order. npm packages are for tests only.

| File | Job |
| --- | --- |
| `load.js` | The states that the map has, and the files it is made of |
| `model.js` | What the data files say, ready for use, and what a point means in words |
| `measure.js` | The math of miles and heights |
| `app.js` | The map, its layers, and the list of lines |
| `line.js` | A line's page and its chart |
| `fly.js`, `qr.js`, `settings.js` | Flyover, QR codes, and the settings menu with sharing |
| `ahead.js` | What lies ahead of a rider, the warnings, and the parts of a plan. Only math, so it is tested without a page |
| `plan.js` | Plans: the page, the flags, and the text in a link |
| `ride.js`, `record.js` | Ride mode with GPS, and recorded rides with GPX |
| `reports.js` | Riders' reports on the page: the form, the answers, and what waits for service |
| `offline.js`, `store.js` | Map pictures kept on the phone, and everything else that is kept there |
| `backup.js`, `install.js`, `practice.js` | The backup file, the home screen, and the practice ride with the phone check |
| `phone.js` | The four pages of a phone, touching and swiping, and what was going on when the map was closed |
| `sw.js` | Opens the map without service |
| `el.js` | Makes a piece of the page out of names and texts |
| `server/local.js` | Runs the map on this computer, and takes reports there |
| `server/reports/` | What happens to a report, the same here and later on AWS: the rules, where they are kept, which line a spot is on, and the owner's command |
| `data/<state>/` | `lines.js`, `heights.js`, `points.js` and `places.js`, written by the scripts |
| `scripts/` | Builds the data, one state at a time. The README has the steps |

## Rules

- **Never call a line open, legal or safe to ride,** in the app or in the documents. Nobody has checked that. A line's page
  always says that it is private property and that the owner has to agree.
- **When in doubt, keep people off.** Track that one source calls unused and another shows in use is *Trains may run*, in red.
- **Do not guess facts.** Every status has its source and date, and what nobody knows is shown as unknown. What a script has
  worked out is an estimate: a dashed diamond, and the word *Estimate*.
- **No private people.** The list of 1996 has remarks with owners' names. `lines.py` keeps only railroads, companies and
  public bodies, and drops the remarks. A test checks this. Keep a new source just as clean.
- **A report is made of fixed words, a place and a day.** No free text and no photos, because everyone sees it at once and
  nobody checks it first. The server checks everything again that the page sends. An address stays in memory, and a phone's
  number is kept only scrambled, and differently for each report. The privacy policy promises both.
- **A report never makes a line look better than it is.** It only adds trouble. When two of the same day disagree, the one
  who could not get past counts.
- **Do not edit built data.** Change the script behind it and run it again. What is known about a single bridge goes into
  `KNOWN` in the state's own script, with its source.
- **It has to open as a file.** People double-click `index.html`, so nothing may depend on a server, except live reports.
  Data files are scripts that set a variable on `window`.
- **Nothing may be tied to Pennsylvania** outside of `load.js`, `scripts/states/pa.py` and `data/pa/`.
- **The computer version keeps its layout.** Phone features show only for `(max-width: 900px), (pointer: coarse)`.
- **A new file goes into `load.js` and `sw.js`.** A test compares the two.
- **What people saved has to survive.** Plans, rides and maps are on their phones, in the way `store.js` keeps them. Places are
  kept as spots on the ground and lines by their id, not by miles alone. If you change how something is kept, the new version
  still has to read the old one, and backup files from before.
- **All line layers come before the first symbol layer** in `app.js`. One after it makes 3D and the flyover much slower.
- **What depends on the zoom** is decided by a layer's `minzoom` and `maxzoom` or in `app.js`, because in 3D the zoom in a
  layer's style differs between tiles.
- **Colors** come from the variables at the top of `style.css`, so that dark mode works. The five kinds of line are in `app.js`
  too, and a third set there is for photos. They were checked for people who cannot tell red from green. Check them again
  if you change one, and keep a pattern of its own for each kind.
- **Names from map data** go into the page as text, with `el.js`, and never as HTML.
- **The privacy policy** in `index.html` has to stay true. If the page stores, sends or loads something new, change the
  policy and its date in the same turn.
- **Look at both** light and dark, computer and phone, and at a line that is turned around or cut to a stretch.
- **Write plainly.** Short sentences and everyday words, in the app and in the comments.

## Test

    npm install
    npx playwright install chromium webkit
    npm test
    npm run test:pages

Run both before you commit. `npm test` checks the data, the math and the files, and takes seconds. `npm run test:pages`
opens the map on a simulated computer, iPhone and Android phone and at eight screen sizes, and takes about ten minutes. It
replaces the map pictures with empty ones, so it asks other people's servers for nothing. It starts the map on port 8133, with
reports in memory that all of its tests share, so each test reports about miles of its own. Set `PORT` to run two parts at the
same time. On a busy computer, run one part
at a time: `npx playwright test --project=computer`, or `android`, `iphone` or `sizes`. `WORKERS=1` makes it slower and
easier on the computer.

GPS, compass, battery and installing need a real phone, so say that they are untested. Also go through *Done when* in
REQUIREMENTS.md.
