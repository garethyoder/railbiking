"""What the short names of railroads stand for. Only ones that are beyond doubt; any other stays as its source has it."""
import re

NAMES = {
    "PRR": "Pennsylvania Railroad", "B&O": "Baltimore & Ohio Railroad", "Reading": "Reading Railroad", "NYC": "New York Central Railroad",
    "LV": "Lehigh Valley Railroad", "Erie": "Erie Railroad", "L&NE": "Lehigh & New England Railroad", "PS&N": "Pittsburg, Shawmut & Northern Railroad",
    "CNJ": "Central Railroad of New Jersey", "WM": "Western Maryland Railway", "P&LE": "Pittsburgh & Lake Erie Railroad",
    "DL&W": "Delaware, Lackawanna & Western Railroad", "D&H": "Delaware & Hudson Railway", "P&S": "Pittsburg & Shawmut Railroad",
    "Monongahela": "Monongahela Railway", "H&BTM": "Huntingdon & Broad Top Mountain Railroad", "C&PA": "Coudersport & Port Allegany Railroad",
    "Montour": "Montour Railroad", "B&LE": "Bessemer & Lake Erie Railroad", "NYS&W": "New York, Susquehanna & Western Railway",
    "NYO&W": "New York, Ontario & Western Railway", "EBT": "East Broad Top Railroad", "C&I": "Cambria & Indiana Railroad",
    "WB&H": "Wilkes-Barre & Hazleton Railway", "LEF&C": "Lake Erie, Franklin & Clarion Railroad", "L&WV": "Lackawanna & Wyoming Valley Railroad",
    "P&WV": "Pittsburgh & West Virginia Railway", "B&S": "Buffalo & Susquehanna Railroad", "BR&P": "Buffalo, Rochester & Pittsburgh Railway",
    "WA&G": "Wellsville, Addison & Galeton Railroad", "MPA": "Maryland & Pennsylvania Railroad", "EL": "Erie Lackawanna Railway",
    "CR": "Conrail", "PC": "Penn Central", "N&W": "Norfolk & Western Railway", "NS": "Norfolk Southern Railway", "CSXT": "CSX Transportation",
    "AMTK": "Amtrak", "SEPA": "SEPTA", "BPRR": "Buffalo & Pittsburgh Railroad", "RJCP": "R.J. Corman Railroad", "RBMN": "Reading, Blue Mountain & Northern Railroad",
    "CSAO": "Conrail Shared Assets", "WE": "Wheeling & Lake Erie Railway", "AVR": "Allegheny Valley Railroad", "WNYP": "Western New York & Pennsylvania Railroad",
    "CN": "Canadian National Railway", "DL": "Delaware-Lackawanna Railroad", "YRC": "York Railway", "STRT": "Stewartstown Railroad", "KJR": "Kiski Junction Railroad",
    "SWP": "Southwest Pennsylvania Railroad", "POHC": "Pittsburgh & Ohio Central Railroad", "KKRR": "Knox & Kane Railroad",
    "TCKR": "Turtle Creek Industrial Railroad", "JVRR": "Juniata Valley Railroad", "UCIR": "Union County Industrial Railroad", "BVRY": "Brandywine Valley Railroad",
    "LVRR": "Lycoming Valley Railroad", "MIDH": "Middletown & Hummelstown Railroad", "NBER": "Nittany & Bald Eagle Railroad", "NSHR": "North Shore Railroad",
    "ESPN": "East Penn Railroad", "SBRR": "Stourbridge Railroad", "EBG": "Eastern Berks Gateway Railroad", "SRC": "Strasburg Rail Road", "URR": "Union Railroad",
    "WCOR": "Wellsboro & Corning Railroad", "CNYK": "Central New York Railroad", "L&S": "Luzerne & Susquehanna Railway", "SH": "Steelton & Highspire Railroad", "USG": "the federal government",
}
# Other ways the sources write the same ones.
SAME = {
    "RDG": "Reading", "BO": "B&O", "PLE": "P&LE", "MTR": "Montour", "BLE": "B&LE", "MGA": "Monongahela", "ERIE": "Erie", "LNE": "L&NE", "WAG": "WA&G",
    "C & PA": "C&PA", "H&BT": "H&BTM", "LEF": "LEF&C", "WLE": "WE", "BR & P": "BR&P", "CXST": "CSXT", "PRR/P&LE": "PRR", "Pennsylvania RR": "PRR",
    "Pennsylvania": "PRR", "Pennsylvania Railroad": "PRR", "Reading Railroad": "Reading", "Reading Company": "Reading", "New York Central": "NYC",
    "New York Central Railroad": "NYC", "Baltimore and Ohio Railroad": "B&O", "Erie Railroad": "Erie", "Lehigh Valley Railroad": "LV", "Lehigh Valley": "LV",
    "Lehigh & New England": "L&NE", "Lehigh and New England Railroad": "L&NE", "Central Railroad of New Jersey": "CNJ", "Consolidated Rail Corporation": "CR", "Conrail": "CR",
    "Delaware, Lackawanna and Western Railroad": "DL&W", "Delaware and Hudson Railway": "D&H", "Lackawanna and Wyoming Valley Railroad": "L&WV",
    "Norfolk Southern": "NS", "Norfolk Southern Railway": "NS", "Norfolk Southern Railwayo": "NS", "CSX": "CSXT", "CSX Transportation": "CSXT",
    "Southeastern Pennsylvania Transportation Authority": "SEPA", "SEPTA": "SEPA", "R.J. Corman Railroad Group": "RJCP", "RJ Corman": "RJCP",
    "National Railroad Passenger Corporation": "AMTK", "Reading Blue Mountain and Northern Railroad": "RBMN", "Buffalo and Pittsburgh Railroad": "BPRR",
    "W&LE": "WE", "Wheeling and Lake Erie Railway": "WE", "Buffalo & Susquehanna": "B&S", "Buffalo, Rochester and Pittsburgh": "BR&P",
    "Wellsville, Addison & Galeton Railroad": "WA&G", "Pittsburg and Shawmut Railroad": "P&S", "Coudersport and Port Allegany Railroad": "C&PA",
    "East Broad Top": "EBT", "Montour Railroad": "Montour", "Western Maryland Railway": "WM", "LS": "L&S", "Pittsburgh and Ohio Central Railroad": "POHC",
    "Western New York and Pennsylvania Railroad": "WNYP", "Wellsboro and Corning Railroad": "WCOR", "Conrail Shared Assets Operations": "CSAO", "Delaware–Lackawanna Railroad": "DL",
}
# These had many lines, so the name of the company does not say which one it is.
LARGE = {"PRR", "B&O", "Reading", "NYC", "LV", "Erie", "L&NE", "CNJ", "WM", "P&LE", "DL&W", "D&H", "CR", "PC", "NS", "CSXT", "AMTK", "SEPA", "EL", "N&W"}


def short(name):
    """One way to write each company."""
    name = (name or "").strip()
    return SAME.get(name, name) or None


def full(name):
    return NAMES.get(short(name), name)


def owner(code):
    """The owner of a track. The federal map only has codes, and one that is not known here says nothing to anyone."""
    name = full(code)
    return None if not name or re.fullmatch(r"[A-Z&]{1,5}", name) and name != "SEPTA" else name
