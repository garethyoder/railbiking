# Product requirements

What Railbike Mapper has to do, for whom, and how far along each part is. This is a living document: every new or
changed requirement goes in here as it comes up. [README.md](README.md) explains how to use the map, and
[AGENTS.md](AGENTS.md) how to work on it. "Railbike Mapper" is a working name.

Last updated: 2026-12-27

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
| M1 | A website for railbiking, with a map that works like the one of Backpacking Mapper | Planned | 2026-12-27 |
| M2 | It starts with Pennsylvania, and can grow to all states | Planned | 2026-12-27 |
| M3 | All abandoned railroads are found and plotted on the map | Planned | 2026-12-27 |
| M4 | Points of interest are plotted: trestles, bridges, tunnels, road crossings and the like | Planned | 2026-12-27 |
| M5 | Places that cannot be passed are plotted, because of vegetation, boulders and the like | Planned | 2026-12-27 |
| M6 | There is a light and a dark mode | Planned | 2026-12-27 |
| M7 | The map can be viewed in 3D | Planned | 2026-12-27 |

### Trips

| ID | Requirement | Status | Asked |
| --- | --- | --- | --- |
| T1 | People can plan a trip with their phone | Planned | 2026-12-27 |
| T2 | People can track their trip with their phone | Planned | 2026-12-27 |

### Sharing and reports

| ID | Requirement | Status | Asked |
| --- | --- | --- | --- |
| S1 | People can share the app with others | Planned | 2026-12-27 |
| S2 | A report about a blocked spot is visible to everyone right away | Planned | 2026-12-27 |

### The project

| ID | Requirement | Status | Asked |
| --- | --- | --- | --- |
| D1 | All requirements are documented in one file, which is updated with every new one | Built | 2026-12-27 |
| D2 | Every change is in a changelog | Planned | 2026-12-27 |
| D3 | There are terms and conditions and a privacy policy | Planned | 2026-12-27 |
| D4 | It has a version, as major.minor.patch | Planned | 2026-12-27 |
| D5 | It is built and tried on the owner's computer first. It goes to AWS when the owner says that it is ready | Planned | 2026-12-27 |
| D6 | On AWS, `prod` uses the CloudFront plan without a monthly price, and `test` is only a folder in S3 | Planned | 2026-12-27 |

## Decided while building

Choices that were not asked for, with the reason.

- **Every line says what is left of it** (M3): rails in place, abandoned, now a trail, or gone. A railbike needs rails, and
  most of these lines have none.
- **A fifth kind is "Trains may run"** (M3). OpenStreetMap calls about 190 miles of track unused that the federal rail map
  lists as in use, or that lie next to track in use. Somebody could get killed there, so they are red and never look rideable.
- **A trestle is only called one if a source does** (M4). The others are shown as bridges.
- **Trouble spots that a computer worked out look different from reported ones** (M5), and say "Estimate".
- **Reports have no free text and no photos** (S2), because they are public at once and nobody checks them first.

## Changes

| Date | What changed |
| --- | --- |
| 2026-12-27 | Document started, with the first requirements |
