# ADDA Deployment, Cloud Costs, Testing & Troubleshooting Guide

## 1. Making ADDA Live on Vercel (Frontend) + Free Cloud Backend

> **Important architectural note:** Vercel hosts the **React/Vite frontend** globally on CDN (`vercel.json` is already configured). Because ADDA uses **persistent Socket.IO WebSockets** and **WebRTC SFU media**, the Node.js API server (`apps/api`) and SFU cannot run as stateless Vercel Serverless Functions—pair Vercel with **Render** (free tier via `render.yaml`) and **LiveKit Cloud** (free developer tier).

### External Services & Cost Breakdown

| Service | Purpose | Free Tier / Cost | Required Env Vars |
| --- | --- | --- | --- |
| **Vercel** | Frontend React app (`apps/web`) | **Free** (Hobby plan, 100 GB bandwidth/mo) | `VITE_API_URL`, `VITE_WS_URL` |
| **Render** (or Railway / Fly.io) | Backend API + Socket.IO (`apps/api`) | **Free** tier on Render (spins down after 15m idle; $7/mo Starter for always-on) | `CORS_ORIGIN`, `JWT_SECRET`, `INVITE_HMAC_SECRET` |
| **LiveKit Cloud** (or self-hosted Docker) | WebRTC SFU for 10-user voice/video/screen | **Free** Build tier (up to 5,000 participant-mins/mo, built-in TURN) | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` |
| **Neon / Supabase** (optional Phase 6 DB) | PostgreSQL for persistent accounts/friends | **Free** tier (500 MB) | `DATABASE_URL` |
| **Tenor API** (optional) | Live GIF search (falls back to curated GIFs if unset) | **Free** Google/Tenor API key | `TENOR_API_KEY` |

### Step-by-Step Live Deployment (GitHub -> Render -> Vercel)

1. **Push this folder to a GitHub repository** (`main` branch).
2. **Create a free LiveKit Cloud project** at `https://cloud.livekit.io` -> copy `LIVEKIT_URL` (`wss://...livekit.cloud`), `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
3. **Deploy Backend on Render** using the included [render.yaml](file:///Users/hansiii/Downloads/Chillflix/render.yaml):
   - Connect your GitHub repo on Render -> New Blueprint -> select `render.yaml`.
   - Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
   - Temporarily set `CORS_ORIGIN=*` (update to your exact `https://your-app.vercel.app` URL after step 4).
   - Note your Render URL, e.g. `https://adda-api.onrender.com`.
4. **Deploy Frontend on Vercel**:
   - Import the same GitHub repo on `https://vercel.com/new` (root directory `.`, Vercel automatically reads [vercel.json](file:///Users/hansiii/Downloads/Chillflix/vercel.json)).
   - Add Vercel Environment Variables:
     - `VITE_API_URL=https://adda-api.onrender.com`
     - `VITE_WS_URL=https://adda-api.onrender.com`
   - Deploy -> copy your live URL (e.g. `https://adda-gang.vercel.app`).
5. **Lock down `CORS_ORIGIN` on Render** to `https://adda-gang.vercel.app`.

### Local Docker / Self-Hosted VPS Deployment

- **Local infra (Redis + Postgres + LiveKit):** `docker compose up -d`, then `pnpm dev`.
- **Self-hosted VPS:** Use [infra/nginx/adda.conf](file:///Users/hansiii/Downloads/Chillflix/infra/nginx/adda.conf) (HTTPS via Let's Encrypt) + [infra/coturn/turnserver.conf](file:///Users/hansiii/Downloads/Chillflix/infra/coturn/turnserver.conf) + [apps/api/Dockerfile](file:///Users/hansiii/Downloads/Chillflix/apps/api/Dockerfile) + [apps/web/Dockerfile](file:///Users/hansiii/Downloads/Chillflix/apps/web/Dockerfile).

---

## 2. Manual Cross-Browser QA Checklist

- [ ] **Chrome / Edge (Windows & macOS):** Create room, join in second profile, test camera/mic in lobby, toggle `M` / `V` / `C` / `F`, share browser tab with audio.
- [ ] **Safari (macOS / iOS):** Join Mode A movie room and verify click-to-start gesture prompt appears if autoplay is blocked; verify layout responsiveness on mobile portrait.
- [ ] **Firefox:** Verify local video file selection + partial hash verification + `.srt`/`.vtt` subtitle rendering.
- [ ] **Edge Cases:** 11th user sees `Room Full (10/10)`; locked room blocks join; waiting-room admit/decline works live; tab refresh restores room state; host leaving promotes co-host/oldest guest; closing room ends session for all.

---

## 3. Troubleshooting FAQ

- **Echo when watching movies without headphones:** Enable **Push-to-Talk** in Media Settings or plug in headphones. ADDA also enables WebRTC acoustic echo cancellation (`echoCancellation: true`) and auto-ducks movie volume when someone speaks.
- **Black screen during Screen Share (Mode B):** Netflix, Prime Video, and Disney+ use hardware DRM (Widevine/FairPlay) that browsers black out by design. Switch to **Mode A (Synced Playback)** with your own file, direct URL, or YouTube.
- **Camera or Mic not working:** Ensure the site is served over `https://` (or `localhost`), check browser site permissions, and verify another app (Zoom/Meet) isn't locking the webcam.
- **Lag or robotic voice on slow Wi-Fi:** Open **Media Settings** and enable **Audio-first bandwidth saver** (`audioOnlyMode`) or switch Screen Share to the **Low Bandwidth (720p 15fps)** preset.

---

## 4. Post-Launch Roadmap

1. **PostgreSQL Persistence Activation:** Wire Prisma repository adapters in `AccountManager` for multi-region persistent friends & watch history.
2. **Scheduled Hangouts & Calendar Links:** Recurring Friday-night room links with `/schedule` reminders.
3. **Custom Room Themes & Localization:** Complete Telugu (`te`) and Hindi (`hi`) UI translations and seasonal room backdrops.
4. **More Plug-in Games:** Add Codenames-style word grid and Karaoke lyrics sync using `GameEnginePlugin`.
5. **Native Mobile Companion (Capacitor / React Native):** Picture-in-Picture background audio & push notifications.
