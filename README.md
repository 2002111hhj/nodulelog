# NoduleLog

A field log for legume growers and agronomy students that turns root-nodule
observations into an estimate of biological nitrogen fixation — and of the
fertilizer (and money) that fixation can replace.

Built for the AWS Builder Center **Amplify Your Ideas** hackathon
(#social-good). The author is a master's student in Resources and Environment
researching biological nitrogen fixation, with a computer-science background.

## What it does

- **Plots**: register a plot (name, area, legume crop, sowing date).
- **Observations**: record what you see when you dig up a plant — date,
  nodules per plant, share of pink (active) nodules, notes, and an optional
  photo (resized in the browser to at most 800 px and stored locally with
  the observation; click a thumbnail to view it full-size).
- **Dashboard**: estimated fixed nitrogen (kg N) as a headline range, the
  equivalent urea (kg) and its value at an editable urea price, a per-plot
  interval chart, and a per-plot trend over observation dates.
- **Rotation advice**: simple rules based on crop and fixation level suggest
  what to plant next to use the nitrogen the legumes left behind.
- **Sample data**: one click loads two demo plots so the dashboard is
  meaningful before you enter anything.

## The estimate, honestly

Per-observation estimate =

```
crop potential range (kg N/ha/season, from published literature)
  × min(nodules per plant / 40, 1)
  × share of pink (active) nodules
```

Crop potential ranges used (conservative picks where sources disagree):
soybean 100–200, peanut 50–120, Chinese milk vetch 50–70, alfalfa 150–250,
other legumes 40–100 kg N/ha/season. The dashboard sums only the **latest**
observation per plot × plot area, so repeated observations never double-count.

This is an **estimate, not a measurement**. It is meant to make an invisible
process visible enough to act on — e.g. deciding how much urea a following
crop still needs — not to replace soil testing.

## Run it

No build step. Open `index.html` in a browser, or serve the folder with any
static server:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

Data is stored in the browser's `localStorage`; nothing leaves the device.
The urea price used for the urea-equivalent value is editable in the UI
(default ¥2.2/kg).

## Deployment & cost

Deployed on AWS Amplify (free tier) as a static site. Running cost during
the hackathon judging period is effectively $0 within the AWS Free Tier
credits; the app itself has no backend and no per-user cost.

## Files

- `index.html` — page structure
- `style.css` — styling
- `app.js` — data layer, estimation logic (`NLCore`), UI
