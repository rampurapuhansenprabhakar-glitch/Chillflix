# ADDA Architecture, SFU Choice & Bandwidth Budget

## 1. Architecture Diagram

```mermaid
flowchart LR
  Client["Browser Clients (up to 10)<br/>React + Vite + Zustand + livekit-client"]
  WS["ADDA State Server<br/>Fastify REST + Socket.IO"]
  SFU["LiveKit SFU<br/>Opus DTX/FEC + Simulcast + Dynacast"]
  TURN["coturn STUN/TURN<br/>Strict NAT Traversal"]
  Store["State Store<br/>In-Memory / Redis Pub-Sub"]
  DB["PostgreSQL + Prisma<br/>Accounts, Friends, Reports"]

  Client <-->|"HTTPS REST + JWT + WSS"| WS
  Client <-->|"DTLS-SRTP Audio/Video/Screen"| SFU
  Client -.->|"ICE Relay fallback"| TURN
  WS <-->|"Room, Chat, Watch Sync, Games"| Store
  WS -.->|"Mint Room AccessToken"| SFU
  WS -.->|"Accounts & Social"| DB
```

## 2. Why SFU (LiveKit) Instead of Full-Mesh P2P or mediasoup

- **Why not Full-Mesh P2P?** With 10 participants, each browser must encode and upload **9 separate video+audio streams** (~13–18 Mbps upload per user), causing severe packet loss, CPU thermal throttling, and high latency on normal home Wi-Fi.
- **Why LiveKit SFU (Preferred)?**
  - Each user uploads **1 simulcast stream** (`180p` / `360p` / `720p`) + Opus voice (`DTX + RED/FEC`), and the SFU forwards only the needed layers (`dynacast` + `adaptiveStream`).
  - Built-in active speaker detection, automatic connection quality scoring, and official `livekit-server-sdk` + `livekit-client`.
  - Free **LiveKit Cloud** sandbox tier for instant testing with Vercel/Render, plus trivial self-hosting via single Go binary / Docker.
- **mediasoup Alternative:** If full Node.js/C++ worker control inside a single VPS is preferred without running a separate LiveKit server, `mediasoup` + `mediasoup-client` provides equivalent SFU routing (plain RTP transports + simulcast consumers) behind the same Socket.IO signaling plane.

## 3. Bandwidth Budget for 10 Participants (Target: Stable on 10–20 Mbps Home Wi-Fi)

| Stream Type | Upstream per User | Downstream per User (9 Remotes) | Notes |
| --- | --- | --- | --- |
| Opus Audio (DTX + FEC) | 24–40 kbps | ~100 kbps avg (DTX silences idle mics) | Audio prioritized on congestion |
| Webcam Simulcast (3 layers: 180p/360p/720p) | 0.9–1.5 Mbps total | **Theater strip:** 9 × 180p (~1.4 Mbps)<br>**Gallery:** active speaker 360p + 8 × 180p (~2.0 Mbps) | `dynacast` pauses unviewed layers |
| Screen Share (Mode B: Movie 1080p30) | 2.5–3.5 Mbps (sharer only) | 2.5–3.5 Mbps | Prioritized over webcams |
| Synced Watch (Mode A) | < 2 kbps (control/heartbeat) | < 5 kbps | Movie never routed through server |
| **Total Typical Room** | **~1.5 Mbps up** (4.5 Mbps if sharing) | **~2.5–5.5 Mbps down** | Comfortably fits 10–20 Mbps Wi-Fi |

## 4. Graceful Degradation Ladder

1. **Stage 1 (Normal):** Simulcast 720p/360p/180p + active speaker highlight.
2. **Stage 2 (Mild Congestion):** LiveKit `adaptiveStream` drops remote tiles to lowest 180p layer (`~120 kbps`).
3. **Stage 3 (Screen Share + Low Bandwidth):** Remote webcam video pauses to preserve Screen Share smoothness and voice clarity.
4. **Stage 4 (Weak Network / CPU Alert):** `ConnectionQuality.Poor` triggers automatic `audioOnlyMode` (hides remote videos, keeps Opus voice + chat + Mode A playback sync < 100 kbps).
