import { describe, expect, it } from 'vitest';
import type { ServerSimGame } from '@phalanx-engine/protocol';
import { DEFAULT_CONFIG } from '../src/config/defaults.js';
import {
  fillHumanSlot,
  parseServerMatch,
} from '../src/services/serverMatch.js';
import type { QueuedPlayer } from '../src/types/index.js';

const GAME: ServerSimGame = {
  id: 'relay-fixture',
  tickRate: 20,
  configKeys: ['mapId'],
};

const HOST: QueuedPlayer = {
  playerId: 'h1',
  username: 'h1',
  socketId: 'sock-h1',
  joinedAt: 0,
  kind: 'human',
};

const SLOTS = [
  { slot: 0, team: 0, kind: 'human', playerId: 'h1' },
  { slot: 1, team: 1, kind: 'human', playerId: 'h2' },
];

function parse(raw: unknown) {
  return parseServerMatch({
    raw,
    host: HOST,
    gameType: 'skirmish',
    catalog: [GAME],
    config: DEFAULT_CONFIG,
  });
}

const base = {
  gameId: 'relay-fixture',
  simMode: 'server',
  slots: SLOTS,
};

describe('parseServerMatch absenceExpire', () => {
  it('omits absenceExpire so expiry stays a forfeit', () => {
    const parsed = parse(base);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.prepared.absenceExpire).toBeUndefined();
    expect(parsed.prepared.absencePolicy).toBeUndefined();
    expect(parsed.prepared.extras).toEqual({});
  });

  it('accepts forfeit without a policy and keepBot with one', () => {
    const forfeited = parse({ ...base, absenceExpire: 'forfeit' });
    expect(forfeited.ok).toBe(true);
    if (!forfeited.ok) return;
    expect(forfeited.prepared.absenceExpire).toBe('forfeit');
    expect(forfeited.prepared.absencePolicy).toBeUndefined();

    const kept = parse({
      ...base,
      absencePolicy: 'walker',
      absenceExpire: 'keepBot',
      mapId: 3,
    });
    expect(kept.ok).toBe(true);
    if (!kept.ok) return;
    expect(kept.prepared.absencePolicy).toBe('walker');
    expect(kept.prepared.absenceExpire).toBe('keepBot');
    expect(kept.prepared.extras).toEqual({ mapId: 3 });

    const filled = fillHumanSlot(kept.prepared, {
      playerId: 'h2',
      username: 'h2',
      socketId: 'sock-h2',
      joinedAt: 1,
      kind: 'human',
    });
    expect(typeof filled).not.toBe('string');
    if (typeof filled === 'string') return;
    expect(filled.absenceExpire).toBe('keepBot');
    expect(filled.absencePolicy).toBe('walker');
  });

  it('rejects an invalid absenceExpire', () => {
    for (const absenceExpire of ['keep', 'KeepBot', '', 1, null]) {
      const parsed = parse({ ...base, absencePolicy: 'walker', absenceExpire });
      expect(parsed.ok).toBe(false);
      if (parsed.ok) continue;
      expect(parsed.message).toBe(
        "absenceExpire must be 'forfeit' or 'keepBot'"
      );
    }
  });

  it('rejects keepBot without absencePolicy', () => {
    const parsed = parse({ ...base, absenceExpire: 'keepBot' });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.message).toBe(
      "absenceExpire 'keepBot' requires absencePolicy"
    );
  });
});
