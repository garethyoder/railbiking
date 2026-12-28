"""What only Pennsylvania has."""
from common import PASDA, layer

NAME, CODE, FIPS, GEOFABRIK = "Pennsylvania", "PA", "42", "pennsylvania"
BOX = 39.71, -80.53, 42.28, -74.68  # south, west, north, east

# Businesses that take people out on railbikes, from their own websites. The places are where the Census Bureau has their addresses.
TOURS = [
    dict(name="Pennsylvania Rail Bike", at=[-75.18496, 41.47825], where="Hawley, Wayne County", about="About 10 miles there and back.", season="Memorial Day weekend to Halloween, as of December 2026.", link="https://www.parailbike.com/"),
    dict(name="American Rail Bike Adventures", at=[-76.76589, 39.85668], where="Seven Valleys, York County", about="About 7 miles there and back, through the Howard Tunnel.", season="Dates as on their website.", link="https://americanrailbike.com/"),
    dict(name="Secret Valley Excursions", at=[-75.66306, 40.26244], where="Pottstown, Montgomery County", about="About 4 miles there and back on the Colebrookdale Railroad.", season="Dates as on their website.", link="https://www.parailbiketours.com/"),
]

# What is known about a bridge beyond the map data. It changes the bridge that is closest to the place. All bridges on track
# with rails were looked at in aerial photos in December 2026. These are the ones that are not there any more.
KNOWN = [
    dict(at=[-78.58886, 41.7626], name="Kinzua Bridge", kind="removed", note="A tornado threw down eleven of its towers in 2003. The rest is in Kinzua Bridge State Park.",
         link="https://www.pa.gov/agencies/dcnr/recreation/where-to-go/state-parks/find-a-park/kinzua-bridge-state-park/history"),
    dict(at=[-80.10675, 40.01813], kind="removed", note="OpenStreetMap still has it, but the aerial photos of 2017, 2019 and 2022 show no bridge over the creek."),
    dict(at=[-80.09935, 40.01784], kind="removed", note="OpenStreetMap still has it, but the aerial photos of 2019 and 2022 show no bridge over the creek."),
    dict(at=[-75.4815, 39.88358], kind="removed", note="OpenStreetMap still has it, but the aerial photo of 2022 shows only its two ends beside the creek."),
]


def inventory():
    """The inactive railroads that Penn State listed in 1996, from 1:24,000 topographic maps."""
    return layer(PASDA + "PennsylvaniaStateUniversity/MapServer/4", "1=1", size=1000)
