# Pit lane data

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
The pit lane coordinate database and derived pit lane data are available under
the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
The included pit-lanes.json lists the selected way IDs and their ordered
geographic coordinates by round of the 2025 calendar. build_tracks.py
projects the data, snaps the endpoints to the circuit and resamples the lanes.

Rounds 1, 2, 3, 8, 10, 13, 16, 18, 20 and 22 were sourced via
[mvoof/F1TrackDownloader](https://github.com/mvoof/F1TrackDownloader/tree/c5c476e308b592abe4d886bc94b7ba15221ee625/tracks_geojson).
The other rounds were extracted from OpenStreetMap via Overpass and the
OSM map API. The magnified garage, bay allocation and driving times are
illustrative. The geometry is not an official historical survey.
