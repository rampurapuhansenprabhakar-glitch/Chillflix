# ADDA Protocol, Database Schema & NTP Sync Spec

## 1. Sync Algorithm (Mode A Watch Together)

Implemented in [packages/shared/src/sync.ts](file:///Users/hansiii/Downloads/Chillflix/packages/shared/src/sync.ts):

1. **NTP-Style Clock Offset (`computeClockOffsetMs`):**
   - On socket connect and every 8 seconds, the client sends `net:ping { clientSentAt }`.
   - Server immediately replies `net:pong { clientSentAt, serverTime }`.
   - Client computes `rtt = clientReceivedAt - clientSentAt` and `offset = serverTime - (clientSentAt + rtt / 2)`.
   - High-RTT outlier samples (> 50th percentile RTT) are discarded; the median of the lowest-RTT half estimates `clockOffsetMs = serverTime - localTime`.
2. **Authoritative Timeline Anchor:**
   - The server stores `{ isPlaying, anchorMediaTimeSec, anchorServerTimeMs, playbackRate }` and broadcasts `watch:heartbeat` every **3 seconds** (`SYNC_HEARTBEAT_MS = 3000`).
   - At any local instant $t_{\text{local}}$, expected media time is:
     $$T_{\text{expected}} = \text{anchorMediaTimeSec} + \max\!\left(0, \frac{(t_{\text{local}} + \text{clockOffsetMs}) - \text{anchorServerTimeMs}}{1000}\right) \times \text{playbackRate}$$
3. **Drift Correction (`evaluateDriftCorrection`):**
   - `|drift| <= 300 ms`: aligned (`playbackRate = baseRate`).
   - `300 ms < |drift| <= 1500 ms`: **soft correction** via `playbackRate` smoothly nudged into `[0.95, 1.05]` so audio pitch remains natural without stutter.
   - `|drift| > 1500 ms`: **hard seek** directly to $T_{\text{expected}}$.
4. **"Wait for Everyone" Buffering:**
   - Clients emit `watch:status { status: 'buffering' | 'ready' | 'mismatch', fileHash }`.
   - When `waitForEveryone` is enabled and any participant buffers while playing, the server freezes `anchorMediaTimeSec`, sets `pausedByBuffer = true`, and broadcasts `watch:state`. Once all participants report `ready`, playback resumes automatically from the frozen anchor.

## 2. REST API Endpoints

- `GET /api/health` — service status, LiveKit/DB/Redis config flags, active room count.
- `GET /api/gifs/search?q=...` — GIF search (Tenor v2 when `TENOR_API_KEY` is set; curated fallback otherwise).
- `POST /api/rooms` — create room, returns `RoomSnapshot`, host `Participant`, JWT, HMAC invite signature.
- `GET /api/rooms/:codeOrId/preview` — public pre-join metadata (`accessSummary`, `hasPassword`, `waitingRoomEnabled`, capacity).
- `POST /api/rooms/:codeOrId/join` — join room or enter waiting room (`waiting_approval`).
- `POST /api/rooms/:codeOrId/media-token` — authenticated LiveKit token + STUN/TURN ICE server list.
- `GET /api/rooms/:codeOrId/snapshot` — authenticated full state restoration (late joiners & tab refresh).
- `PATCH /api/rooms/:codeOrId/settings` — host/co-host lock, lobby toggle, playback/game/share permissions, `waitForEveryone`.
- `POST /api/rooms/:codeOrId/waiting-decision` — admit/reject waiting guest.
- `POST /api/rooms/:codeOrId/leave` & `POST /api/rooms/:codeOrId/close`.
- Phase 6 Account & Social routes: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/profile`, `GET /api/friends`, `POST /api/friends/request`, `POST /api/friends/:id/respond`, `POST /api/invites/send`, `GET /api/notifications`, `POST /api/notifications/read`, `GET/POST/DELETE /api/safety/block`, `POST /api/safety/report`.

## 3. Socket.IO Event Spec

- **Room & Moderation:** `room:snapshot`, `room:participant_joined`, `room:participant_updated`, `room:participant_left`, `room:settings_updated`, `room:waiting_queue_updated`, `room:activity_updated`, `room:moderate`, `room:force_mute`, `room:removed`, `room:closed`, `lobby:approved`, `lobby:rejected`.
- **Chat & Interaction:** `chat:send`, `chat:message`, `chat:dm`, `chat:react`, `chat:reaction_updated`, `chat:typing`, `reaction:send`, `reaction:floating`, `poll:create`, `poll:vote`, `poll:close`, `poll:updated`, `queue:add`, `queue:remove`, `queue:updated`.
- **Watch Together:** `watch:set_source`, `watch:control`, `watch:status`, `watch:stop`, `watch:state`, `watch:heartbeat`.
- **Games:** `game:launch`, `game:action`, `game:exit`, `game:state`, `game:secret_word`.

## 4. Database Schema

Defined in [apps/api/prisma/schema.prisma](file:///Users/hansiii/Downloads/Chillflix/apps/api/prisma/schema.prisma): `User`, `Friendship`, `Notification`, `BlockRecord`, `ReportRecord`, `RoomHistory`.
