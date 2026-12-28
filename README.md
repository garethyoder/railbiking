# Railbike Mapper

A map of old railroads for people who ride railbikes. It shows what is left of each line, what is on it, and where it may
be blocked. It starts with Pennsylvania: about 3,900 lines and 9,200 miles, of which 186 are out of service with the rails
still in place.

**Most of these lines are private property, and track that is out of service can still carry trains.** The map does not
say where you may go. Get the owner's permission first.

The map is not on the web yet. It runs on your own computer, see *Open it*. "Railbike Mapper" is a working name.

[REQUIREMENTS.md](REQUIREMENTS.md) lists what it has to do and how far along that is. [CHANGELOG.md](CHANGELOG.md) says
what changed in each version. [AGENTS.md](AGENTS.md) is for working on the code.

## What it shows

Every line has the color of what is left of it:

| On the map | What it means | Miles |
| --- | --- | --- |
| Purple with ties | **Rails in place.** Out of service, and the rails are still there as far as the sources know | 186 |
| Red with light dashes | **Trains may run.** One source calls it unused, but another shows it in use, or it lies right beside track in use. Keep off | 188 |
| Thin gray-brown | **Abandoned.** The rails are probably gone | 6,683 |
| Green | **Now a trail** | 1,350 |
| Gray dots | **Built over** by a road or something else, or no trace is left | 817 |

- **Click a line** for its page: what is left of it, which source says so and from when, its miles and heights, bridges,
  tunnels, crossings, possible trouble, history, and the owner where one is known. Drag across the chart, or type two
  miles, and the page covers only that stretch.
- **Along the lines** are trestles, bridges, bridges that are gone, tunnels, road crossings, gates, and the places where a
  line meets track in use. They show when you zoom in or pick a line.
- **Trouble** comes in three kinds. A yellow diamond is something that a rider has **reported**. A round sign is something that
  a mapper wrote down, such as *closed* or *washed out*. A dashed diamond is an **estimate** that nobody has checked: no
  bridge found, nothing mapped in between, a steep hillside above, or trees and brush over the track.
- **The list** can be sorted by rails, length or name, and searched by line, railroad, county or town. Untick a kind of line
  to hide it.
- **3D view** has a slider for the height of the hills. *Fly over in 3D* on a line's page follows the line from above.
- **Settings** has satellite photos, a topo map, roads, hill shading, and dark mode, which follows your device until you
  switch it.
- **Share** gives a link and a QR code, for the map or for one line. On a phone it opens the phone's own share menu.
- **Railbike tours you can book** lists the three businesses in Pennsylvania that take people out on railbikes.
- **Reverse**, on a line's page, counts the miles from the other end.

## Plan and ride

- **Plan** is on a line's page, and at the bottom of a phone's screen. Type the mile of a stop, hold your finger on the line on
  the map (right-click it on a computer), or tap a sign there. *Stay the night here* starts a new day. The time is the distance
  divided by your own riding speed. It leaves out stops, and carrying your railbike around things.
- **Send this plan to a phone** gives a QR code and a link. The plan itself is in the link and is not kept anywhere else.

The rest is for phones:

- **Ride** follows you along the line and shows how far it is to trouble, the next road, and your next stop. It speaks up a
  third of a mile before a bridge that is gone or track that may have trains, and when you leave the line. It finds out by
  itself which way you ride.
- **Record** keeps the way that you rode. Under *Saved* you can share it as a GPX file. It pauses while the phone is locked,
  because phones do not let a web page see the GPS then, so keep the screen on.
- **Save for offline**, on a line's page, keeps its map for places without service. The whole Irvona Branch, with its 29 miles,
  takes about 20 MB, and more than twice that with satellite photos.
- **Add to home screen** lets the map open like an app, also without service. On an iPhone do this first, and save your maps in
  the app.
- **Saved** has your maps and rides, a file with everything to keep safe, and a **practice ride** to try it all at home.

Phones allow GPS and offline maps only on a website with https. So these need the map on the web, which it is not yet. At
home, the practice ride works in a narrow browser window too.

## Report a blocked spot

- **Report a blocked spot** is on a line's page under *Trouble*, in *Ride* as a yellow sign on the map, in the menu when you
  hold your finger on a line, and in the box about a bridge or crossing. Pick what is in the way and if you can get past.
  In *Ride* it is about the place where you are.
- **Everyone sees it** within a minute or so: the place, what is in the way, if you can get past, and the day. Nobody sees
  who sent it. There is no text to write and no photo, because nobody checks a report first.
- **Have you been there?** The box about a report asks this. *Still there* keeps it on the map. It goes away once two people
  say *Gone* or three say *Not true*, or a year after someone last said that it is there.
- **Without service** a report waits on your phone. It goes out when the map is open and you have service again.
- **Take it back** is in the box about your own report. If others have seen the same thing, it stays until one more person
  says that it is gone.

## Open it

With [Node](https://nodejs.org) installed, run this in the project's folder, and open http://localhost:8080:

    npm start

Only your own computer can open that address. If something else uses it already, `npm start -- 8081` takes another one.
Opening `index.html` in a browser works too, but without reports. There is nothing to install or build, and no API key. The
map pictures need an internet connection.

### Look after the reports

Reports that are sent on this computer are kept in `server/kept/`, which does not go to GitHub. To read them, or to take one
off the map, run this in another window:

    npm run reports
    npm run reports -- hide <id, line or day>
    npm run reports -- show <id, line or day>

The first one lists every report with its id, also those that are off the map. `hide` takes one off by its id, all of a line,
such as `irvona-branch`, or all that came on a day, such as `2026-12-28`. `show` puts them back. By its id, it also brings
back a report that answers have taken off the map.

## Where the data comes from

| What | Source |
| --- | --- |
| Old railroads, bridges, tunnels, crossings, gates, notes, towns | [OpenStreetMap](https://www.openstreetmap.org/copyright), as the daily file of [Geofabrik](https://download.geofabrik.de/) |
| Which track is in use, who owns it, and 115 miles that OpenStreetMap does not have | [North American Rail Network](https://catalog.data.gov/dataset/north-american-rail-network-lines), US Department of Transportation |
| More bridges, and how they are built | Railroad Bridges, US Department of Transportation |
| History, such as the last year of use, and 156 miles that OpenStreetMap does not have | [Inactive railroads](https://www.pasda.psu.edu/uci/DataSummary.aspx?dataset=93), listed by Penn State in 1996 |
| Heights | USGS 3D Elevation Program |
| Trees and brush over the track | NAIP aerial photos of the US farm agency, by way of Microsoft's Planetary Computer |
| Counties and outlines of the states | US Census Bureau |
| Tours | The websites of the businesses |
| Satellite, topo and road pictures | USGS The National Map |
| 3D terrain, hill shading | Terrain Tiles on AWS |

No line is drawn by hand. The files in `data/` that are made from OpenStreetMap are under its license, the
[Open Database License](https://opendatacommons.org/licenses/odbl/).

### How far to trust it

- **Rails.** A line has *rails in place* if OpenStreetMap calls the track out of service and the federal map does not list it
  as in use. Nobody has checked on the ground. Twenty lines, among them the ten with the most rails, were compared with aerial
  photos at five places each. All of them follow a visible track or its trace, but under trees a photo cannot show rails.
- **Bridges.** All 70 bridges on track with rails were looked at in aerial photos. Three were gone, and the map says so. A few
  cannot be seen for trees. The other bridges were not checked, and nobody knows which ones are safe.
- **Trestles.** A bridge is only called a trestle if a source calls it one, so many trestles are shown as bridges.
- **Trees and brush** were only looked for on track that has rails. The method was tested on 150 places in use and 150 out of
  service. It called 1% of the first covered, and 32% of the second.
- **No bridge found** means that the ground drops away and no map shows a bridge. Of 30 such places, one did have a bridge.
- **Boulders.** No public source says where they are. Until a rider reports some, a steep hillside above the track is the best
  hint there is.
- **Reports** come from other riders, and nobody checks them. One can be wrong or old, and a line without any can still be
  blocked.
- **Miles** are measured along the line on this map, so they differ from a railroad's own mileposts.

## Test

    npm install
    npx playwright install chromium webkit
    npm test
    npm run test:pages

The first set checks the data, the math and the files. The second one opens the map on a simulated computer, iPhone and
Android phone, and at eight screen sizes. It also rides along a line with a simulated GPS, and sends reports from one browser
to another.

## Build the data again

    python -I scripts/build.py pa

It needs Python 3.11 or later and Node, and no extra packages. The first run downloads about 450 MB, asks for 590,000
heights and looks at 3,500 places in aerial photos, so it takes a few hours. Everything that it downloads is kept in `scripts/cache/`.
Delete `state.osm.pbf` there to start from newer map data. A single step runs with its name after the state:

| Step | What it does |
| --- | --- |
| `fetch` | Downloads the maps |
| `lines` | Joins thousands of pieces into lines, and works out what is left of each |
| `places` | Towns and counties |
| `heights` | Heights along the lines |
| `photos` | Looks at the track in aerial photos |
| `points` | Bridges, tunnels, crossings, trouble |

## Add a state

1. Write `scripts/states/<state>.py`. `de.py` has all that a state needs. `pa.py` shows what else it can have: a list of its
   own, tours, and what is known about single bridges.
2. Run `python -I scripts/build.py <state>`.
3. Add the state to `STATES` in `load.js`, with links to its laws about trespassing and railroad property. As soon as there
   are two states, people can choose one above the list of lines.
4. Name those laws in the terms in `index.html` too, and run the tests. They check every state in that list.
5. Compare some of its lines with satellite photos before anyone uses it.

Delaware was built this way as a test, which took about three minutes. It is not on the map.
