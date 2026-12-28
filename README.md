# Global Travels

A static travel dashboard: HTML, CSS, JavaScript and [Plotly.js](https://plotly.com/javascript/). There is no build step and no server. The look matches the [NFL Charter Flights](https://nfl-flights.plotly.app) dashboard. It replaces the [Tableau version](https://public.tableau.com/views/GlobalTravels/GlobalTravels).

## Add a trip

1. Add a row to `data/trips.csv`:

   | Column | Value |
   | --- | --- |
   | `id` | Next number; sets the order of the list |
   | `year`, `month` | `2026`, `1`-`12` |
   | `from`, `to` | Codes from `data/airports.csv` |
   | `mode` | `flight` or `train` |
   | `round_trip` | `yes` (counts miles and legs twice) or `no` |
   | `notes` | Shown publicly. Put it in double quotes if it contains a comma |

2. If an airport is new, add it to `data/airports.csv`. `flag` is the country's two-letter code, such as `fr` (see [circle-flags](https://github.com/HatScripts/circle-flags)). Set `home` to `yes` only for home airports, which are left out of the cities, states and countries counts.

Miles are calculated from the coordinates. If a row has a mistake, the page says which one.

## Run locally

```bash
python3 -m http.server 8051 --bind 127.0.0.1
```

Then open http://127.0.0.1:8051. Opening `index.html` directly won't work, because browsers block loading the CSVs from `file://`.

## Embed

`?embed=1` hides the header, stays in the light theme with a transparent background, and posts the page height to the host page as `{ type: 'global-travels:height', height }`, so the host can size the iframe.
