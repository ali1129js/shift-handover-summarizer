# Schichtübergabe · Shift handover summarizer

Loads and checks the shift CSV export of the fictional Northwind Pharma OEE dashboard demo, as a first step before a shift handover is written.

Use only fictional Northwind data. Do not upload real plant data.

## Features (HND-01)

- Upload a CSV file up to 2 MB, or choose one of three bundled fictional samples: a normal shift, a shift with many stops, and a night shift.
- The parser reads exactly the header `typ,datum,schicht,minute,uhrzeit,oee_prozent,station,status,grund,start_uhrzeit,dauer_min` and the row types `intervall`, `stillstand` and `anlagenstatus`, with or without a BOM, including quoted fields.
- A wrong header, unknown row types, invalid numbers, mixed dates or shifts, and empty files are rejected, naming the line and the problem. A rejected file does not replace a previously loaded valid one.
- Light and dark themes.

The samples in `public/samples/` were generated from the fictional demo in oee-dashboard-demo.

## Development

```
npm ci
npm run dev
npm run guard
npm run typecheck
npm test
npm run build
```

Not deployed yet.
