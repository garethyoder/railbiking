# Product requirements

What Railbike Mapper has to do, for whom, and how far along each part is. This is a living document: every new or
changed requirement goes in here as it comes up. [README.md](README.md) explains how to use the map, and
[AGENTS.md](AGENTS.md) how to work on it. "Railbike Mapper" is a working name.

Last updated: 2026-12-28

## The problem

A railbike needs a railroad with its rails still in place and no trains on it. Nobody has one map that shows where those
are. Old railroads are scattered over map projects, federal lists and state inventories, and most of them have lost
their rails. Nothing public says where a line is blocked by brush, rocks or a missing bridge, so people find that out
when they get there.

## Who it is for

People who ride railbikes, or would like to, and anyone who likes to follow old railroads. They plan at home on a
computer or phone, and carry an iPhone or an Android phone along the line, often where there is no signal.

## Goals

1. One map shows every abandoned railroad of a state, and which ones still have rails.
2. A click on a line answers what someone wants to know before going: what is left of it, how long it is, what is on it,
   where it may be blocked, and what is known about its owner.
3. It is always clear what is known, what is only estimated, and where each fact comes from.
4. On the line, one look at the phone answers: where am I, what is ahead, and how far is it.
5. People warn each other about blocked spots.
6. Other states can be added without rebuilding the map.
7. It costs nothing to use, and next to nothing to run.

## Not part of it

- Saying that a line is legal or safe to ride. Most are private property, and the map says so on every line.
- Photos and written comments from users, accounts, and app store apps.
- Lines that trains use, except to show where an old line touches one.

## Requirements

| Status | Meaning |
| --- | --- |
| Planned | Asked for, not built yet |
| Built | Works, and passed the tests on this computer |
| Check on a phone | Built, but only a real phone can show that it works |
| Dropped | No longer wanted. It stays listed, with the reason |

### The map

| ID | Requirement | Status | Asked |
| --- | --- | --- | --- |
| M1 | A website for railbiking, with a map that works like the one of Backpacking Mapper | Built | 2026-12-27 |
| M2 | It starts with Pennsylvania, and can grow to all states | Built | 2026-12-27 |
| M3 | All abandoned railroads are found and plotted on the map | Built | 2026-12-27 |
| M4 | Points of interest are plotted: trestles, bridges, tunnels, road crossings and the like | Built | 2026-12-27 |
| M5 | Places that cannot be passed are plotted, because of vegetation, boulders and the like | Built, as mappers' notes, estimates, and what riders report (S2) | 2026-12-27 |
| M6 | There is a light and a dark mode | Built | 2026-12-27 |
| M7 | The map can be viewed in 3D | Built | 2026-12-27 |

### Trips

| ID | Requirement | Status | Asked |
| --- | --- | --- | --- |
| T1 | People can plan a trip with their phone | Check on a phone | 2026-12-27 |
| T2 | People can track their trip with their phone | Check on a phone | 2026-12-27 |

### Sharing and reports

| ID | Requirement | Status | Asked |
| --- | --- | --- | --- |
| S1 | People can share the app with others | Check on a phone. A link works for others once the map is on the web | 2026-12-27 |
| S2 | A report about a blocked spot is visible to everyone right away | Check on a phone. Other people see it once the map is on the web | 2026-12-27 |

### The project

| ID | Requirement | Status | Asked |
| --- | --- | --- | --- |
| D1 | All requirements are documented in one file, which is updated with every new one | Built | 2026-12-27 |
| D2 | Every change is in a changelog | Built | 2026-12-27 |
| D3 | There are terms and conditions and a privacy policy | Built | 2026-12-27 |
| D4 | It has a version, as major.minor.patch | Built | 2026-12-27 |
| D5 | It is built and tried on the owner's computer first. It goes to AWS when the owner says that it is ready | Built | 2026-12-27 |
| D6 | On AWS, `prod` uses the CloudFront plan without a monthly price, and `test` is only a folder in S3 | Planned | 2026-12-27 |

## Done when

Open the map with `npm start` and go through this before a change counts as done:

| For | Do this | It passes when |
| --- | --- | --- |
| M1, M3 | Open the map, then zoom in | Lines cover the state, and those with rails or trains stand out |
| M3 | Untick *Abandoned* in the list, and search for a town | Those lines go from the map, and the list has the lines near the town |
| M3 | Click a line, then drag across its chart | Its page says what is left, with sources, and then covers only that stretch |
| M4 | Zoom in on the Irvona Branch and click some signs | Each says what it is, and nothing is called safe |
| M5 | Open *Trouble* on its page | Estimates are in a dashed box of their own |
| M6 | Switch on *Dark mode*, and open the map again | It is still dark |
| M7 | Press *3D view*, then *Fly over in 3D* on a line's page | It has hills, and the camera follows the line to its end |
| T1 | Press *Plan* on a line's page, add two stops, and choose *Stay the night here* at the first one | It has two days, with miles, climb and time, and flags on the map |
| T1 | Press *Send this plan to a phone* and open the link in another browser | The same plan opens there |
| T2 | In a narrow window, open *Saved* and start the practice ride | The map follows the line, and the three numbers count down |
| S1 | Press *Share* on a line's page and open the link | The same line opens |
| S2, M5 | Open the same line in two browsers, for example Chrome and Edge. In one, open *Trouble* and press *Report a blocked spot* | It has a yellow sign in the other one within a minute |
| S2 | Click the sign and answer *Gone*, in a third browser or a private window too | It goes from the map after the second answer |
| S2 | Start the practice ride and report something | Nothing is sent |
| D3, D4 | Look under the list of lines | Terms, privacy policy and the version are there |

What a real phone has to show before *Check on a phone* becomes *Built*, once on an iPhone and once on an Android phone:

| For | Do this | It passes when |
| --- | --- | --- |
| T1 | Hold your finger on a line and tap *Stop here* | The stop is on the map and under *Plan* |
| T1 | Point the camera at the code of a plan on a computer | The plan opens on the phone |
| T2 | Add the map to the home screen, save a line there, and switch on airplane mode | The map opens from its icon, and shows the line in detail |
| T2 | Start *Ride* outside and move along a line, or a road beside it | The blue dot is where you are, and the map turns with the line |
| T2 | Record for an hour with the screen on | The miles are right, and it is clear how much battery it took |
| T2 | Lock the phone for a minute while recording, then go on | The recording goes on, with a gap |
| S1 | Press *Share* | The phone's own share menu opens, and the link that it sends opens the map |
| S2 | In airplane mode, start *Ride* near a line and report something. Then switch airplane mode off | It is on the map at the place where you are, waits under *Saved*, and goes out by itself |

## Decided while building

Nobody asked for these in so many words. Say so if one is wrong, and it changes.

- **Every line says what is left of it** (M3): rails in place, abandoned, now a trail, or built over. A railbike needs rails,
  and most of these lines have none.
- **A fifth kind is "Trains may run"** (M3). OpenStreetMap calls about 190 miles of track unused that the federal rail map
  lists as in use, or that lie next to track in use. Somebody could get killed there, so they are red and never look rideable.
- **The sources have thousands of pieces, and the map joins them to lines** (M3). A long branch is a line of its own. If no
  source has a name, the line is called after its railroad and the places nearby, and its page says so.
- **The list has the lines of a mile or more, and those with at least a tenth of a mile of rails** (M3). The others are on the
  map, and open with a click.
- **Private people are left out** (M3). The list that Penn State made in 1996 has remarks with the names of owners. The map
  shows only railroads, companies and public bodies as owners.
- **Towns and counties are on the map** (M1), because a line is hard to find without them.
- **A line's page has a height chart, a flyover, history, and a button that turns it around** (M1, M7), as in Backpacking
  Mapper.
- **A trestle is only called one if a source does** (M4). The others are shown as bridges.
- **Gates, fences, ends of track, and places where a line meets track in use are points as well** (M4).
- **The three businesses that take people out on railbikes are on the map** (M4), because they have track that they may use.
- **What mappers wrote down is shown in fixed words** (M5), such as *Closed* or *Washed out*, and never in their own words.
- **Trouble spots that a computer worked out look different** (M5), and say "Estimate". There are four kinds: the ground drops
  away and no bridge is mapped, no source shows the line in between, a steep hillside above the track, and trees or brush
  over the track in an aerial photo.
- **All bridges on track with rails were looked at in aerial photos** (M4). Three were gone and are marked.
- **On the map of the whole state the points are hidden** (M4), because they would bury the lines.
- **Dark mode follows the device until someone chooses** (M6).
- **The kinds of line can be told apart by people who cannot tell red from green** (M3), and each has a pattern of its own.
- **A link can open one line** (S1). Nothing else is in it. As long as the map is only on this computer, the box says that the
  link works for nobody else.
- **Delaware was built too, as a test, and is not on the map** (M2). As soon as there are two states, people choose one above the
  list of lines.
- **A plan is a row of stops on one line, in either direction** (T1). *Stay the night here* splits it into days. It takes six
  miles an hour until someone sets their own speed.
- **Planning also works on a computer** (T1), because the bigger screen is nicer for it, and the plan goes to the phone.
- **A plan is not a permission** (T1). Each one says so, and warns about trains, missing rails and known trouble on its way.
- **Riding needs no compass** (T2). Steel rails disturb it, so the map turns with the line, and works out the direction from how
  someone moves.
- **The warnings come a third of a mile ahead** (T2): for trains, bridges that are gone, what mappers wrote down, gates, gaps,
  breaks in the line, and main roads. Steep hillsides and brush are only in the list.
- **Someone is off the line at 75 meters** (T2), and only after several readings, because the mapped line and the GPS can both be
  wrong under trees.
- **Maps for offline use, the home screen, a backup file, and a practice ride** (T2), as in Backpacking Mapper. Old railroads are
  often where there is no service.
- **The version stays below 1.0.0 until the map has been tried on real phones** (D4).
- **Reports have no free text and no photos** (S2), because they are public at once and nobody checks them first. People pick
  one of seven things that can be in the way, and whether they could get past: yes, by carrying, or no.
- **A report has a yellow sign** (S2), like the warnings along a road. Where signs are too close together, it is the one that
  shows. Ride mode warns of it a third of a mile before, in red if nobody can get past.
- **Others can answer "still there", "gone" or "not true"** (S2). Two who say gone or three who say not true take a report off
  the map. "Still there" makes up for everyone who said gone before. After a year without one, a report drops off.
- **The same trouble within 160 feet is one report** (S2), so that a fallen tree does not have ten signs. If two people of
  the same day disagree about getting past, the one who could not counts.
- **Nobody signs in** (S2). A phone makes up a number for itself, and it is kept scrambled, differently for each report. So
  people can take back their own report, and what is kept does not show which reports are from the same person.
- **There are limits** (S2): 40 reports and answers an hour for one visitor, 300 new reports a day for a state, and one answer
  to a report from one address within an hour. The spot has to be on a line of the map.
- **The owner can hide reports and bring them back** (S2), with a command on this computer.
- **A report can be about an earlier day** (S2), because some people write them at home. In ride mode it is about now and the
  place where someone is.
- **The map looks for new reports every 45 seconds, and every five minutes on a ride** (S2), to go easy on the battery.

## Limits

- No public source says where boulders lie, trees have fallen or a line is overgrown. Until riders report it, there are only
  estimates (M5).
- Nobody checks a report before everyone sees it (S2). Someone who means harm can send false ones up to the limits, or use
  two addresses to say that a true one is gone. The owner can put both right, but only afterwards.
- A report that waits for service goes out only while the map is open (S2). Phones do not let a web page do that by itself.
- *Rails in place* means that the sources say so. Nobody has walked these lines, and some rails may be gone (M3).
- The owner is known for 498 of 3,894 lines (M3).
- The history comes from 1996 (M3).
- Trees and brush were only looked for on track that has rails (M5).
- A web page cannot see the GPS while the phone is locked, so a recording pauses then (T2). Only an app from an app store
  could go on.
- The time in a plan leaves out stops and carrying (T1). Nobody can say how long it takes to get around a missing bridge.

## Still open

- [ ] Try it on a real iPhone and a real Android phone (T1, T2, S1). That needs the map on the web, because phones allow GPS and
  offline use only with https.
- [ ] Have someone who knows the law read the terms and the privacy policy (D3).
- [ ] When the map goes on the web, name the host in the privacy policy, and what it records about visitors (D3, D6).

## Changes

| Date | What changed |
| --- | --- |
| 2026-12-27 | Document started, with the first requirements |
| 2026-12-28 | Version 0.1.0. M1 to M7, S1 and D2 to D5 are built. *Done when*, *Limits* and *Still open* added |
| 2026-12-28 | Version 0.2.0. T1 and T2 went from *Planned* to *Check on a phone*. Their rows are in *Done when* |
| 2026-12-28 | Version 0.3.0. S2 went from *Planned* to *Check on a phone*. M5 now has riders' reports too. *Done when*, *Decided while building* and *Limits* say more about reports |
