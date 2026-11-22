# MIDAS Monitoring & Management Dashboard

Static front end for SEPM Mini Project 1 (Habib University). Designed by Azyan Ahmed, restyled by Shaheer Baig.
Runs on dummy data from DATA_SPEC v1.0 (`public/data/dashboard_data.js`). No backend calls.

Live: https://midas.zoosh.tech

## Run locally

```bash
python3 -m http.server 8765 --directory public
```

Sign in with any address ending `@midas-safety.example` and the demo password shown on the sign-in page.

## Deploy

```bash
npx wrangler deploy
```

Cloudflare Worker `midas-dashboard`, static assets from `public/`, custom domain `midas.zoosh.tech`.

## Views

| View | What it shows |
|---|---|
| Overview | Alerts needing a response with Mark dealt with, what was dealt with today and by whom, the four areas, latest events, cameras and data link |
| Area 1, Area 2 | Live feed, figures, trend chart, records |
| Alerts | Needs response, Dealt with, All today. Screenshot, note and response per alert |
| Logbook | Every event, each row opens its alert or area |
| Reports | Period summary and CSV export |
| Cameras | Camera wall from CCTV health |
