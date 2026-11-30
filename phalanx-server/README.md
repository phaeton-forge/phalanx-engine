# Phalanx Server

The lockstep server for [Phalanx Engine](../README.md). It matchmakes,
keeps private rooms, owns the tick clock, and rebroadcasts commands in a
stable order. With no `sim` hook it never simulates the world. Pass
`createServerSim` and it runs the same `defineGame` as the clients, as a
lockstep peer: bots, state hashes, and snapshots. It still does not
stream positions or health.

For the full picture, see the [root README](../README.md).

## Table of Contents

- [Installation](#installation)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Minimal Configuration](#minimal-configuration)
- [Configuration Reference](#configuration-reference)
- [Game Types](#game-types)
- [Game Modes](#game-modes)
- [Server simulation](#server-simulation)
- [Event Hooks](#event-hooks)
- [API](#api)
  - [Phalanx Class](#phalanx-class)
  - [Socket.IO Protocol Reference](#socketio-protocol-reference)
- [Game Start Synchronization](#game-start-synchronization)
- [TLS / WSS Configuration](#tls--wss-configuration)
- [Advanced Topics](#advanced-topics)
  - [HTTP Extension Hooks](#http-extension-hooks)
  - [Private Room Recovery](#private-room-recovery)
  - [Trusted Server-Side Private Room Creation](#trusted-server-side-private-room-creation)
- [Related Packages](#related-packages)
- [License](#license)

## Installation

```bash
npm install @phalanx-engine/server
```

## Requirements

- Node.js `>= 24.0.0`

## Quick Start

```typescript
import { Phalanx } from '@phalanx-engine/server';

const app = new Phalanx({
  port: 3000,
  tickRate: 20,
  gameMode: '3v3',
});

app.start().then(() => {
  console.log('Phalanx server running on port 3000');
});
```

## Minimal Configuration

A typical production-ready configuration looks like this:

```typescript
import { Phalanx } from '@phalanx-engine/server';

const app = new Phalanx({
  port: 3000,
  tickRate: 20,
  gameMode: '3v3',
  countdownSeconds: 5,
  readyTimeoutMs: 30000,
  enableStateHashing: true,
  desync: {
    enabled: true,
    action: 'end-match',
  },
});

await app.start();
```

See the full reference below for every available option.

## Configuration Reference

```typescript
import { Phalanx, PhalanxConfig } from '@phalanx-engine/server';

const config: Partial<PhalanxConfig> = {
  // === Server ===
  port: 3000, // Server port (default: 3000)
  cors: { origin: '*' }, // CORS configuration
  extraRequestHandler: async (req, res) => {
    // Optional: mount trusted webhooks or custom HTTP endpoints on the
    // same HTTP server. Return true when the request was fully handled.
    if (req.method === 'POST' && req.url === '/telegram/webhook') {
      res.writeHead(204);
      res.end();
      return true;
    }
    return false;
  },

  // === TLS/SSL (optional) ===
  // See "TLS/WSS Configuration" section below for details
  tls: {
    enabled: true,
    keyPath: '/path/to/privkey.pem',
    certPath: '/path/to/fullchain.pem',
  },

  // === Authentication (optional) ===
  auth: {
    enabled: false, // Set true to require auth tokens
  },

  // === Tick System ===
  tickRate: 20, // Ticks per second (default: 20)
  tickDeadlineMs: 50, // Max wait for commands per tick

  // === Matchmaking ===
  gameMode: '3v3', // Preset: '1v1' | '2v2' | '3v3' | '4v4' | 'FFA4'
  // OR custom:
  // gameMode: { playersPerMatch: 6, teamsCount: 2 },
  matchmakingIntervalMs: 1000,
  countdownSeconds: 5,

  // === Timeouts ===
  timeoutTicks: 40, // Ticks before "lagging" warning
  disconnectTicks: 100, // Ticks before disconnect
  reconnectGracePeriodMs: 30000,

  // === Command Validation ===
  maxTickBehind: 10,
  maxTickAhead: 5,

  // === Command History (for reconnection) ===
  commandHistoryTicks: 200, // Ticks of command history to keep, or 'full'
  // requireBuildId: false,  // reject the match when build ids differ
  // shutdownGraceMs: 0,     // wait after server-shutdown before stop(), and again for archive hooks
  // handleSignals: false,   // SIGTERM → shutdown('sigterm')
  // onMatchArchived: (rec) => {}, // Omit: the log is released, nothing is stored

  // === Ready Handshake ===
  readyTimeoutMs: 30000, // Max time for clients to send ready (default: 30000)

  // === Determinism / Desync Detection ===
  enableStateHashing: true, // Enable server-side hash comparison
  stateHashInterval: 60, // Hint interval for hash submission (default: 60)
  desync: {
    enabled: true,
    action: 'end-match', // 'log-only' | 'end-match'
    gracePeriodTicks: 1, // Consecutive desyncs before taking action
  },

  // === Pause/Resume ===
  pause: {
    maxPausesPerPlayer: 3,
    requireSamePlayerToResume: true,
  },

  // === Session token (opt-in) ===
  // Omit `session` and no token is issued. `match-resume` then
  // answers `{ reason: 'invalid' }`.
  session: {
    secret: 'replace-with-a-secret-of-at-least-32-chars',
    // ttlMs: 60 * 60 * 1000, // default 60 minutes
  },
  // reconnect: { requireSessionToken: false }, // true closes legacy rebind

  // === Absence (opt-in) ===
  // Omit `absence` and a disconnected player never loses the match.
  // import { DEFAULT_ABSENCE } from '@phalanx-engine/server';
  absence: {
    windowMs: 120000, // per absence
    matchBudgetMs: 180000, // per player, for the whole match
  },

  // === Game Types (multi-game-type routing) ===
  tickMode: 'continuous', // Default tick mode: 'continuous' | 'event'
  turnTimeoutMs: 60000, // Turn timeout for event mode (default: 60000)
  gameTypes: [
    {
      gameType: 'moba',
      tickMode: 'continuous',
      tickRate: 20,
      gameMode: '1v1',
      countdownSeconds: 3,
    },
    {
      gameType: 'tactics',
      tickMode: 'event',
      gameMode: '1v1',
      countdownSeconds: 3,
      turnTimeoutMs: 90000,
    },
  ],
};

const app = new Phalanx(config);
```

## Game Types

Phalanx supports running multiple game types on a single server instance. Each game type can override base config values like `tickMode`, `tickRate`, `gameMode`, `countdownSeconds`, and `turnTimeoutMs`.

### Configuration

```typescript
const app = new Phalanx({
  tickRate: 20,
  gameMode: '1v1',
  gameTypes: [
    {
      gameType: 'direct-strike',
      tickMode: 'continuous',
      tickRate: 20,
      gameMode: '1v1',
    },
    {
      gameType: 'chapayev',
      tickMode: 'event',
      gameMode: '1v1',
      turnTimeoutMs: 90000,
    },
  ],
});
```

### Client: Joining a Game Type Queue

Clients declare which game type they want to join via the `queue-join` event:

```typescript
socket.emit('queue-join', {
  playerId: 'player-123',
  username: 'Alice',
  gameType: 'chapayev', // optional — omit for default queue
});
```

Clients that omit `gameType` are placed in a `'default'` queue and use the base config.

### `tickMode: 'event'` (Turn-Based / Tickless)

When a game type uses `tickMode: 'event'`, no server tick loop runs. Instead:

- On `receivePlayerCommands`, the server immediately broadcasts `commands-batch` to all players in the room.
- `currentTick` increments by 1 per broadcast.
- A turn timeout (`turnTimeoutMs`, default 60000ms) starts on game start and resets on each received batch. If the timeout fires, the match ends with reason `'turn-timeout'`.
- `timeoutTicks` / `disconnectTicks` activity tracking is skipped in event mode.
- Pause/resume works identically in both modes.

This is ideal for turn-based physics games (e.g. Chapayev checkers) where game state transitions are driven by player commands only.

### `turnTimeoutMs`

Maximum time (in milliseconds) allowed between command batches in event mode. If no commands arrive within this window, the match ends automatically. Default: `60000` (1 minute).

## Game Modes

```typescript
import { GAME_MODES } from '@phalanx-engine/server';

// Available presets:
// '1v1'  - 2 players, 2 teams
// '2v2'  - 4 players, 2 teams
// '3v3'  - 6 players, 2 teams
// '4v4'  - 8 players, 2 teams
// 'FFA4' - 4 players, 4 teams (Free For All)
```

## Session token and match-resume

Opt-in. Set `session.secret` (at least 32 characters) to issue an
HMAC-SHA256 token at `match-found` (and again at `game-start`).
`exp` is the issue time plus `ttlMs`: first at `match-found`, then
extended when a new token is issued at `game-start` and on rebind.
`ttlMs` defaults to 60 minutes. A drop during countdown can resume.
A match declined or cancelled before start (`ready-timeout`,
`players-not-connected`, `stop` during countdown) tombstones that
`matchId`, so the token is rejected. The token cannot join a
different match.

The token is `base64url(JSON {matchId, playerId, slot, exp})` plus a
MAC of that base64url string. It is signed, not encrypted: the JSON
payload is readable. Do not log the token or `session.secret`.
`slot` is the index in `teams.flat()`
(team 0 first, queue order inside a team).

`match-resume` checks, in order: signature and expiry, a 10-minute
tombstone of an ended match (`'match-ended'` vs `'invalid'`), `buildId`
against `GameRoom.getBuildId()` (`requireBuildId` rejects a missing
id), then `handleReconnect` with the **token's** `playerId`.
`absentDeadline` is the soonest other absence from `getAbsences()`,
in milliseconds left, and is omitted when nobody else is absent.

`reconnect.requireSessionToken: true` rejects `reconnect-match` and
`room-recover` once the match has left `waiting-for-players`
(`room-error` keeps `message: 'session-token-required'` and adds
`reason: 'session-token-required'`). Recover during
`waiting-for-players` stays open, so a player who missed
`match-found` gets the token and can `match-resume`. The flag throws
at startup when `session.secret` is not set. A waiting room can still
be recovered with its code. The default is `false`, which keeps the
previous rebind behaviour. A resume replaces the previous socket:
that socket leaves the room, loses `matchId` / `playerId`, receives
`session-superseded`, and `player-command` / `submit-commands` are
accepted only from the socket `isParticipantSocket` still names.

## Absence while playing

By default a player who disconnects during `playing` never loses: the match
waits. Set `absence` to give them a window to come back. There is no pause.
The absent player's commands simply stop arriving; everyone else keeps
playing, and expiry does not edit the command log.

```typescript
import { Phalanx, DEFAULT_ABSENCE } from '@phalanx-engine/server';

const app = new Phalanx({
  absence: DEFAULT_ABSENCE, // { windowMs: 120000, matchBudgetMs: 180000 }
});
```

`windowMs` and `matchBudgetMs` must be integers greater than 0. The window
may be longer than the budget. The deadline for one absence is
`min(windowMs, budgetLeft)`. The budget is per player and starts at
`matchBudgetMs`. Coming back subtracts the elapsed time, and it does not
go below 0. A budget of 0 expires on a zero-delay timer, not inside the
disconnect handler.

The timer starts only while the match is `playing`, on a socket drop or
(continuous mode) when `disconnectTicks` elapses. A second signal does not
restart it. Disconnecting during `paused` does not start a timer.
`resume()` starts one for each player who is still disconnected, cut by
the budget they have left. A timer that has already started keeps running
if the match is paused afterwards.
`tickMode: 'event'` does not poll `disconnectTicks`, so only a socket drop
starts the timer. `stop()` and any `match-end` clear the timers.

The room receives `player-absent`:

```typescript
interface PlayerAbsentEvent {
  playerId: string;
  deadlineMs: number; // ms until expiry, at send time
  budgetLeftMs: number; // ms of budget left, at send time
}
```

The client counts down from the moment it receives the event.
`player-disconnected` and `player-timeout` are unchanged, including
`gracePeriodMs`.

Returning is the existing `player-reconnected` path (`reconnect-match`,
`room-recover`). There is no extra "returned" event. When `absence` is
enabled, the first message on the socket that is still bound after a
`disconnectTicks` timeout also counts as a return (`connected` becomes
true again and the timer stops). A message during `paused` does the same
when a timer is already running, so expiry cannot end the match after the
player is back. A disconnect during `paused` still starts no timer until
`resume()`, and a message before then leaves `connected` false. Without
`absence`, a message does not set `connected` back to true.

When the timer expires:

- every human is gone → `match-end` `{ reason: 'abandoned' }` with no winner;
- otherwise → `match-end` `{ reason: 'disconnect', winnerTeamId }`.

`winnerTeamId` is the caller's team when they passed one that exists.
Otherwise, if `loserIds` leaves exactly one team with no loser, that team
wins. In FFA, several surviving teams means the field is omitted. An
unknown `winnerTeamId` does not end the match: `ctx.endMatch` returns
`false`, the server logs a warning, and the match stays `playing`.
Existing reasons (`stopped`, `desync`, `turn-timeout`, `ready-timeout`,
`players-not-connected`) are unchanged.

Call `ctx.endMatch({ reason, winnerTeamId?, loserIds? })` from the
`player-command` hook. That hook runs before the command is logged or
broadcast, on both `player-command` and `submit-commands`. That is how a
game finishes a match. It returns `false` when the match is already
finished, and when `winnerTeamId` is not a team in the match. The command
that ended the match is not stored and not broadcast. `getAbsences()`
returns the current absences with
`deadlineMs` / `budgetLeftMs` in the same millisecond sense. A session
resume reads its deadline from the same clock.

## Server simulation

Opt-in. With no `sim` the process stays a pure relay and does not spawn a
worker. Pass a `ServerSimHook` from `createServerSim`. A private room opts
in by passing `matchConfig` on `room-create`:

```typescript
import { Phalanx } from '@phalanx-engine/server';
import { createServerSim } from '@phalanx-engine/game/server';

const app = new Phalanx({
  tickRate: 64,
  sim: createServerSim({
    games: [
      {
        module: '/abs/path/to/game.js',
        export: 'RelayGame',
        configKeys: ['mapId'],
      },
    ],
    mode: 'worker', // 'inProcess' runs the same queue on the relay thread
    snapshotEveryTicks: 1000,
    maxMatches: 8,
  }),
});
```

`simMode: 'server'` plus a registered `gameId` and `slots` starts a
`MatchRunner` (`side: 'server'`) in one shared worker. Integer `matchConfig`
fields are copied into that config only when the game's `configKeys` lists
them. `maxMatches` is reserved when the room is created, including a room
still waiting for humans, and released on cancel, expiry, or match end.
The relay remains the only stamper. `system` and `bot:<slot>` are rejected
on `queue-join`, `room-create`, `room-join`, `room-recover`, and on human
slots. A client command is stamped with the socket's player id. Bot player ids are `bot:<slot>`. A bot decides at sim tick `S`
and targets `S + inputDelayTicks`, the same delay as a human, so the command
is usually waiting before the relay broadcasts that tick. If this room's
lead over the sim exceeds `inputDelayTicks - 1`, `sim-lag` pauses **this
room's** tick loop until the sim catches up. Other rooms keep ticking. A bot
command that still arrives after its tick is reported as `bot-commands-late`
and is not moved onto a later tick.

The sim's digest is compared with each client's `state-hash`. A mismatch
emits `desync` (`ServerDesyncEvent`: `{ playerId, tick }`) to that player
only, and the match continues. The server records that this player has
been told. After it delivers a `match-snapshot` to that player it clears
the flag, so a later divergence — after the client has restored — is
reported again. Relay rooms, with no server sim, still end the match on a
confirmed desync (`desync.action`, default `'end-match'`). Snapshots are
stored in memory (latest only): every
`snapshotEveryTicks`, and on `match-snapshot-request`. Each player has one
pending request; a newer `requestId` replaces the older one, and those
waiters share one snapshot. A player is answered at most once a
second, whether the bytes come from the store or a new sim snapshot. A
request inside that interval is kept (the latest id wins) and answered
when it elapses. The reply goes only to the socket that
asked, with that player's `requestId` (two players may both use `1`).
`match-resume-state` includes `snapshot: { tick }` when one exists.

`Phalanx.endMatch(matchId, result)` ends a live match the same way a sim
outcome does. `onMatchArchived` still runs once. `getPort()` returns the
bound port (`0` in config is the ephemeral port after `start()`).

A thrown tick is `sim-error` for that match, including a game error whose
text says "out of memory". `process.exit` inside a match is `sim-crash` for
that match. A worker heap limit (`ERR_WORKER_OUT_OF_MEMORY`) or a dead
thread ends **every** server match on that worker as `sim-oom` /
`sim-crash`. A later `room-create` gets `room-error` with reason
`sim-unavailable` and does not start. Nothing respawns the worker.
Relay rooms are not on that thread. A normal `close` is not a
`sim-crash`.
`shutdown` / `stop` posts `end` for every server match, waits for the sim
to drop them, then closes the host.

When `absence` is set and the room config includes `absencePolicy`, an
absent human is driven by that bot policy until the absence window expires.
`absenceExpire` defaults to `'forfeit'`: expiry still ends the match
(`disconnect`, or `abandoned` when every human is gone). `'keepBot'`
requires `absencePolicy` and leaves the slot on that bot until the player
returns, which restores `human`. A match with no human still connected
still ends as `abandoned`. Without `absencePolicy`, expiry ends the match
immediately.

## Event Hooks

```typescript
app.on('match-created', (match) => {
  console.log(`Match ${match.id} created with ${match.players.length} players`);
});

app.on('match-started', (match) => {
  console.log(`Match ${match.id} started!`);
});

app.on('player-command', (playerId, command, ctx) => {
  // Custom command validation. Two-argument handlers still work.
  if (command.type === 'destroy-base') {
    // The command is not logged or broadcast when the match ends here.
    ctx.endMatch({ reason: 'base-destroyed', winnerTeamId: 1 });
  }
  return true; // or false to reject
});

app.on('player-timeout', (playerId, matchId) => {
  console.log(`Player ${playerId} timed out`);
});

app.on('player-disconnected', (playerId, matchId) => {
  console.log(`Player ${playerId} disconnected from match ${matchId}`);
});

app.on('player-reconnected', (playerId, matchId) => {
  console.log(`Player ${playerId} reconnected to match ${matchId}`);
});
```

## API

`ServerSimEvents` is re-exported from `@phalanx-engine/protocol`.

### Phalanx Class

```typescript
class Phalanx {
  constructor(config?: Partial<PhalanxConfig>);

  // Lifecycle
  start(): Promise<void>;
  stop(): Promise<void>;
  /**
   * Notify rooms, wait shutdownGraceMs, then stop(). Then wait for
   * onMatchArchived hooks up to shutdownGraceMs again. Idempotent.
   * Worst case is about 2 × shutdownGraceMs plus closing the server,
   * because archives for matches this call stops are queued inside stop().
   */
  shutdown(reason: string): Promise<void>;
  /** End one live match. False when the id is unknown or already finished. */
  endMatch(matchId: string, result: EndMatchResult): boolean;
  /** Bound port after start. Config port 0 becomes the ephemeral port. */
  getPort(): number;

  // Trusted server-side integrations
  createPrivateRoomForHost(params: {
    playerId: string;
    username?: string;
    gameType?: string;
  }): RoomCreatedEvent;

  // Events
  on(event: PhalanxEvent, handler: Function): this;
  off(event: PhalanxEvent, handler: Function): this;

  // Runtime info
  getActiveMatches(): MatchInfo[];
  getQueueSize(): number;
  getConfig(): PhalanxConfig;
}
```

### Socket.IO Protocol Reference

| Event                       | Emit | Receive | Description                                                                                                                                      |
| --------------------------- | ---- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `queue-join`                | ✅   |         | Join matchmaking queue                                                                                                                           |
| `queue-leave`               | ✅   |         | Leave matchmaking queue                                                                                                                          |
| `queue-status`              |      | ✅      | Queue join/leave confirmation                                                                                                                    |
| `match-found`               |      | ✅      | Match created, countdown starting                                                                                                                |
| `match-waiting-for-players` |      | ✅      | Match is waiting for disconnected participants before countdown                                                                                  |
| `game-start`                |      | ✅      | Countdown finished, load assets                                                                                                                  |
| `client-ready`              | ✅   |         | Client finished loading, ready for ticks                                                                                                         |
| `player-ready`              |      | ✅      | A player reported ready                                                                                                                          |
| `match-end`                 |      | ✅      | Match has ended (`reason`, optional `winnerTeamId`)                                                                                              |
| `player-absent`             |      | ✅      | Opt-in: a player is absent during `playing`                                                                                                      |
| `submit-commands`           | ✅   |         | Send game commands                                                                                                                               |
| `submit-commands-ack`       |      | ✅      | Command acknowledgment                                                                                                                           |
| `commands-batch`            |      | ✅      | All commands for a tick                                                                                                                          |
| `tick-sync`                 |      | ✅      | Periodic tick synchronization                                                                                                                    |
| `countdown`                 |      | ✅      | Countdown before game starts                                                                                                                     |
| `submit-state-hash`         | ✅   |         | Submit state hash for desync detection                                                                                                           |
| `hash-comparison`           |      | ✅      | Server hash comparison result                                                                                                                    |
| `pause-game`                | ✅   |         | Request game pause                                                                                                                               |
| `resume-game`               | ✅   |         | Request game resume                                                                                                                              |
| `game-paused`               |      | ✅      | Game was paused                                                                                                                                  |
| `game-resumed`              |      | ✅      | Game was resumed                                                                                                                                 |
| `reconnect-match`           | ✅   |         | Attempt to rejoin a match. Rejected with `session-token-required` when `reconnect.requireSessionToken` is set.                                   |
| `reconnect-status`          |      | ✅      | Reconnection result                                                                                                                              |
| `reconnect-state`           |      | ✅      | Game state for reconnection. Payload unchanged by session tokens.                                                                                |
| `session-token`             |      | ✅      | Opaque HMAC token plus `matchId` and `slot`. Sent at `match-found`, again at `game-start` (extends `exp`), and after `reconnect-state`.          |
| `session-superseded`        |      | ✅      | `{ matchId }`. The previous socket was replaced and is no longer in the match.                                                                   |
| `match-resume`              | ✅   |         | `{ token, buildId?, haveTick }`. `playerId` in the body is ignored.                                                                              |
| `match-resume-state`        |      | ✅      | `{ matchId, slot, currentTick, state, absentDeadline? }`. Sent after `reconnect-state`.                                                          |
| `match-resume-error`        |      | ✅      | `{ reason: 'invalid' \| 'expired' \| 'match-ended' \| 'build-mismatch' }`. No extra detail.                                                      |
| `player-disconnected`       |      | ✅      | Another player disconnected                                                                                                                      |
| `player-reconnected`        |      | ✅      | Another player reconnected                                                                                                                       |
| `room-create`               | ✅   |         | Create a private room                                                                                                                            |
| `room-join`                 | ✅   |         | Join a private room by invite code                                                                                                               |
| `room-cancel`               | ✅   |         | Cancel a previously created room                                                                                                                 |
| `room-recover`              | ✅   |         | Reclaim a room after socket drop (see Private Room Recovery)                                                                                     |
| `room-created`              |      | ✅      | Room created; contains invite `code`                                                                                                             |
| `room-error`                |      | ✅      | Room operation failed; contains `message`                                                                                                        |
| `room-expired`              |      | ✅      | Room TTL exceeded; server evicted the room                                                                                                       |
| `room-cancelled`            |      | ✅      | Host cancelled the room                                                                                                                          |
| `room-recovered`            |      | ✅      | Room successfully reclaimed after socket drop                                                                                                    |
| `match-log`                 | ✅   |         | Request the command log from a tick (`fromTick`, optional `maxTicks`, optional `requestId`). Replaces any stream already running on this socket. |
| `match-log-cancel`          | ✅   |         | Stop that stream. `requestId` cancels only the matching read.                                                                                    |
| `match-log-chunk`           |      | ✅      | One ≤ 2000-tick slice of that log, sent only to the requester. Echoes `requestId` when the request had one.                                      |
| `match-log-error`           |      | ✅      | Log request refused (`not-member`, `not-found`, `invalid`, `truncated`). `matchId` is omitted when it is not a non-empty string.                 |
| `match-error`               |      | ✅      | Match cannot start (`build-mismatch` when `requireBuildId` is set)                                                                               |
| `server-shutdown`           |      | ✅      | Process is stopping; `Phalanx.shutdown()` sends this before `stop()`                                                                             |

## Match archive

`onMatchArchived` is optional. When it is set, the relay calls it **once** after a match that reached `startGame()` ends (`stopped`, `shutdown` — which ends as `stopped` — `desync`, `turn-timeout`, `disconnect`, `abandoned`, and any `endMatch` reason). The argument is a `MatchArchive`: seed, `buildId` (omitted when nobody sent one), teams, end reason, `winnerTeamId` only when `endMatch` resolved one, and the command log.

The hook is **not** called if the match never started: `build-mismatch`, `players-not-connected`, `ready-timeout`, or `stop()` / `shutdown()` during countdown or waiting-for-ready. There is no log yet.

The engine does not write a file, object storage, or a database. That is the game's hook. Without the hook, nothing is built and the room drops its command history when the match ends.

`archive.log` is the stored `PlayerCommand[]` arrays (the same ones broadcast in `commands-batch` and returned by `match-log`), not copies, and not re-serialized by the engine. After the call the relay does not read them. Do not mutate them if something else still holds those arrays.

The hook runs on the main thread. Compress or upload asynchronously (`zlib` async, a stream into storage). A synchronous throw or a rejected promise is logged with the match id; the relay keeps running and other matches keep their ticks. `stop()` alone fires the hook and does not wait. `shutdown()` waits for hooks that are still in flight, up to `shutdownGraceMs` **after** `stop()`. With `shutdownGraceMs` of 0 or unset, shutdown does not await async hooks.

A `match-log` read that is still streaming when the match ends finishes with `match-log-error` `{ reason: 'not-found' }` instead of an empty tail from the released history.

## Game Start Synchronization

Phalanx uses a **ready handshake** protocol to ensure all clients are fully initialized before the simulation begins. This prevents desync caused by clients with different asset download speeds missing early ticks.

### How it works

1. Server emits `game-start` after the countdown completes and enters a `waiting-for-ready` state.
2. Each client receives `game-start`, loads assets, sets up the game world, and initializes all systems.
3. Each client calls `client.sendReady()` to emit `client-ready` to the server.
4. Server receives `client-ready` from **all** connected players, then starts the tick loop.
5. All clients are guaranteed to be subscribed to tick events before tick 0.

If any client fails to send `client-ready` within 30 seconds, the match ends with reason `'ready-timeout'`.

### Usage

Clients **must** call `sendReady()` after initialization:

```typescript
client.on('gameStart', async () => {
  await game.initialize(); // Load assets, set up ECS, etc.
  client.sendReady(); // Tell the server we're ready
});
```

## TLS / WSS Configuration

Phalanx supports secure WebSocket connections (WSS) for production environments.

### Basic TLS Setup

```typescript
import { Phalanx } from '@phalanx-engine/server';

const app = new Phalanx({
  port: 443,
  tls: {
    enabled: true,
    keyPath: '/etc/letsencrypt/live/game.example.com/privkey.pem',
    certPath: '/etc/letsencrypt/live/game.example.com/fullchain.pem',
  },
});

await app.start();
console.log('Phalanx server running with TLS on port 443');
```

### TLS Configuration Options

```typescript
interface TlsConfig {
  /** Enable TLS/SSL encryption */
  enabled: boolean;
  /** Path to the private key file (PEM format) */
  keyPath: string;
  /** Path to the certificate file (PEM format) */
  certPath: string;
  /** Optional path to CA certificate chain (for Let's Encrypt) */
  caPath?: string;
}
```

### Development Mode (No TLS)

When TLS is not configured, the server runs in HTTP/WS mode:

```typescript
const app = new Phalanx({
  port: 3000,
  // No tls config = development mode
});
```

### Let's Encrypt Setup

1. Install certbot:

   ```bash
   sudo apt install certbot
   ```

2. Obtain certificates:

   ```bash
   sudo certbot certonly --standalone -d game.example.com
   ```

3. Configure Phalanx:

   ```typescript
   const app = new Phalanx({
     port: 443,
     tls: {
       enabled: true,
       keyPath: '/etc/letsencrypt/live/game.example.com/privkey.pem',
       certPath: '/etc/letsencrypt/live/game.example.com/fullchain.pem',
     },
   });
   ```

4. Set up certificate auto-renewal:
   ```bash
   sudo certbot renew --dry-run
   ```

> **Note**: You may need to run the server with elevated privileges for port 443, or use a reverse proxy like nginx.

### Client Connection (WSS)

When connecting to a TLS-enabled server from the client:

```typescript
import { PhalanxClient } from '@phalanx-engine/client';

const client = await PhalanxClient.create({
  serverUrl: 'https://game.example.com', // Use https:// for TLS
  playerId: 'player-123',
  username: 'MyPlayer',
});
```

## Advanced Topics

### HTTP Extension Hooks

Use `extraRequestHandler` when an embedding server needs a small HTTP surface on the same port as Phalanx, such as a Telegram webhook, an internal health probe, or a signed partner callback.

```typescript
import { Phalanx } from '@phalanx-engine/server';

const app = new Phalanx({
  port: 3000,
  extraRequestHandler: async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/telegram/webhook') {
      return false; // fall through to Phalanx built-in routes
    }

    if (
      req.headers['x-telegram-bot-api-secret-token'] !==
      process.env.WEBHOOK_SECRET
    ) {
      res.writeHead(401);
      res.end();
      return true;
    }

    // Parse and handle the request body here.
    res.writeHead(200);
    res.end();
    return true;
  },
});
```

Request routing order is:

1. CORS preflight (`OPTIONS`) is answered by Phalanx.
2. `extraRequestHandler` is called.
3. Built-in routes run (`/`, `/health`, `/auth/token`).
4. Unknown routes receive `404`.

Handler contract:

- Return `true` only after fully handling the request, including writing headers/body and ending the response.
- Return `false` to let Phalanx continue with its built-in routing.
- Set any route-specific CORS or content headers yourself for handled custom routes.
- Parse and size-limit request bodies yourself; Phalanx only parses bodies for its own built-in routes.
- If the handler throws, Phalanx logs the error and sends a generic `500` response when headers have not already been sent.

Treat custom HTTP routes as public internet-facing endpoints. Validate webhook secrets or signatures, avoid exposing trusted administrative operations to browsers, and apply rate limiting where appropriate.

### Private Room Recovery

Private rooms support a `room-recover` handshake so a participant whose socket was dropped (e.g. mobile OS suspended the WebSocket while the user was sharing the invite link) can seamlessly reclaim either a waiting room or a private-room match without losing the pending join or countdown state.

`room-recover` requires both the deterministic `playerId` and the original room `code`. Treat the room code as a bearer recovery secret: possession of the code is what proves the caller is allowed to recover that waiting room or match.

#### Recovery protocol

1. Client calls `room-recover` with `{ playerId, code }` after reconnecting.
2. If the code still maps to a waiting room, only the original host can recover it. The server rebinds the host socket and emits `room-recovered`.
3. If the code has already been consumed into a match, any participant in that match can recover with the original code. The server emits `room-recovered` and delegates to the match reconnect flow.
4. If the match is still waiting for disconnected participants, reconnecting everyone starts the countdown. If the match is already in progress, the normal reconnect state is delivered.
5. Server responds with `room-error: { message: 'Room expired' }` on terminal failure. The same generic message is used for missing, expired, wrong-player, and already-finished cases so callers cannot probe room ownership.

#### Server-side room TTL

Waiting rooms are kept alive for `ROOM_TTL_MS` (default 5 minutes) from creation. If the host disconnects, the room remains recoverable until that original TTL expires; if no host socket is connected at expiry time, there is no `room-expired` recipient to notify. Clients should mirror this TTL in their local persistence layer so they do not attempt `room-recover` for a room the server has certainly already evicted.

The client-side [`RoomRecoveryController`](../phalanx-client/README.md#mobile-friendly-room-recovery) handles the full recovery lifecycle automatically when `roomRecovery.enabled: true` is passed to `PhalanxClient`.

### Trusted Server-Side Private Room Creation

Trusted integrations can create a private room for a host that is not currently connected over Socket.IO. This is intended for server-side entry points such as bot commands: the bot creates a room, sends the invite link containing the room code, and the host later opens the game and recovers the room with the same deterministic `playerId`.

```typescript
const room = app.createPrivateRoomForHost({
  playerId: `telegram:${telegramUserId}`,
  username: telegramUsername,
  gameType: 'chapayev',
});

const inviteUrl = `https://game.example.com/?room=${room.code}`;
```

`createPrivateRoomForHost`:

- Requires `playerId` and accepts optional `username` and `gameType`.
- Defaults `username` to `playerId` and `gameType` to the default game type when omitted.
- Returns `{ code }`. If the same host already has an active waiting room, the existing room code is reused rather than creating a duplicate room.
- Throws if Phalanx is not running, if the host is already queued for matchmaking, or if the host is already in an active private-room match.
- Does not emit `room-created`, because there is no host socket yet.

Typical bot/webhook flow:

1. A trusted HTTP handler validates the webhook request.
2. The handler derives a stable server-trusted `playerId` from the external identity, such as `telegram:123456`.
3. The handler calls `createPrivateRoomForHost` and sends the invite URL/code back through the external channel.
4. The host opens the game and emits `room-recover` with the same `playerId` and code.
5. The guest opens the invite and emits `room-join` with the code.

Do not expose `createPrivateRoomForHost` as an unauthenticated browser endpoint. Browser clients should continue using the Socket.IO `room-create` flow, while trusted server integrations should authenticate the external request before creating rooms.

## Fixed-point math and RNG

Fixed-point numbers and the match RNG live in `@phalanx-engine/math` or `@phalanx-engine/game/math`. This package does not re-export them. Match seeds are still `crypto.randomBytes` inside `GameRoom`.

## Related Packages

- [@phalanx-engine/client](../phalanx-client) - Client library for connecting to Phalanx servers

## License

MIT
