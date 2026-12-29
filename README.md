# PATHFINDER R51 — UAE Streets

A 3D browser driving & time-trial game inspired by [GTEUP 2](https://gteup2.vercel.app/), rebuilt for **UAE / Dubai streets** featuring a detailed **2008 Nissan Pathfinder R51 (4.0L VQ40DE V6)**, realistic SUV driving physics, live AI traffic, dynamic dusk/night/day lighting, an interactive Dubai vector map, Garage, Photo Mode, and On-Foot exploration.

## Highlights
- **Realistic Nissan Pathfinder R51 (4.0L V6 LE 4x4)**: Boxy muscular stance, trapezoidal flared wheel arches, chrome V-strut grille with Nissan emblem, hidden vertical C-pillar rear door handles, roof rails, split-glass tailgate, vertical stacked tail lamps, Dubai license plates (`DUBAI A 51404`), 17" 6-spoke alloys with brake rotors/calipers, and 6 factory paint colors in the Garage.
- **Weighty SUV Driving & Audio**: 4.0L VQ40DE torque curve (388 Nm), 5-speed automatic transmission with kickdown, speed-sensitive steering, lateral grip & handbrake drift physics, 3-DOF body pitch/roll/heave suspension, and a real-time procedural Web Audio V6 engine synthesizer.
- **UAE / Dubai Open City**: Sheikh Zayed Road (E11) with overhead bilingual Arabic/English gantry signs, **Salik Toll Gate**, **UAE Speed Radars** (they flash if you pass over 122 km/h!), **Burj Khalifa**, **Emirates Towers**, **Museum of the Future**, Jumeirah Beach Road, date palms, and the shimmering Arabian Gulf.
- **Live Traffic & Pedestrians**: Dubai RTA taxis, Gulf SUVs, sedans, sports coupes, and vans that obey cycling red/amber/green traffic lights and brake dynamically for other vehicles.
- **Full Game Modes**: Free-roam driving, 5 UAE Time Trial checkpoint runs, Interactive Dubai Street Map with GPS routing, Photo Mode (focal length / height / exposure / PNG export), On-Foot exploration (`F`), Gamepad & Mobile Touch support.

## Local Development
```bash
npm install
npm run dev
```

## Deploy on Vercel
1. Push this folder to a Git repository (or run `npx vercel` inside this directory).
2. Vercel auto-detects `vite` and uses `vercel.json` (`npm run build` → `dist`).

## Deploy on Render
1. Create a **New Static Site** (or Blueprint using `render.yaml`) connected to your repository.
2. **Build Command**: `npm install && npm run build`
3. **Publish Directory**: `dist`
