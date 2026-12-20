import { getStore } from '@netlify/blobs';
import { existsSync } from 'node:fs';
import { mkdir, open, stat, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type {
  GamePhase,
  LocationId,
  PrivateBallotView,
  PrivateChatMessage,
  PublicAccusation,
  PublicChatMessage,
  PublicInvestigationEntry,
  PublicResolutionSummary,
  RoomStatus,
} from '../../src/shared/types';
import type { StoredClue, StoredPlayerGameProfile } from './mysteryGenerator';

export const ROOM_STORE_NAME = 'last-alibi-rooms';

export interface StoredPlayer {
  id: string;
  displayName: string;
  tokenHash: string;
  isBot?: boolean;
  isReady: boolean;
  joinedAt: string;
  lastSeenAt: string;
  // Reserved server-only fields for Stage 3+; never returned in public room state
  secretRole: string | null;
  secretObjective: string | null;
}

export type IdempotencyAction =
  | 'join'
  | 'ready'
  | 'start'
  | 'reconnect'
  | 'leave'
  | 'investigate'
  | 'ability'
  | 'forge'
  | 'verify'
  | 'challenge_alibi'
  | 'transfer'
  | 'chat'
  | 'accuse'
  | 'vote'
  | 'solo_advance';

export interface StoredIdempotencyEntry {
  key: string;
  action: IdempotencyAction;
  playerId: string;
  createdAt: string;
}

export interface StoredGameState {
  phase: GamePhase;
  phaseStartedAt: string;
  phaseEndsAt: string | null;
  matchStartedAt: string;
  crimeScene: LocationId;
  crimeWindow: string;
  stolenArtifact: string;
  culpritPlayerId: string;
  witnessStatement: string;
  securityRecordText: string;
  profilesByPlayerId: Record<string, StoredPlayerGameProfile>;
  clues: StoredClue[];
  investigationHistory: PublicInvestigationEntry[];
  publicMessages: PublicChatMessage[];
  privateMessages: PrivateChatMessage[];
  accusations: PublicAccusation[];
  ballotsByPlayerId: Record<string, PrivateBallotView>;
  resolution: PublicResolutionSummary | null;
}

export interface StoredRoom {
  code: string;
  status: RoomStatus;
  isSoloMatch?: boolean;
  hostPlayerId: string;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  version: number;
  players: StoredPlayer[];
  recentRequests: StoredIdempotencyEntry[];
  game: StoredGameState | null;
}

export interface StoredCreateReceipt {
  roomCode: string;
  hostPlayerId: string;
  createdAt: string;
}

export interface RoomWithEtag {
  room: StoredRoom;
  etag: string;
}

export interface RoomBlobStore {
  getRoomWithEtag(code: string): Promise<RoomWithEtag | null>;
  createRoomIfNew(code: string, room: StoredRoom): Promise<{ created: boolean; etag?: string }>;
  updateRoomIfMatch(
    code: string,
    room: StoredRoom,
    etag: string
  ): Promise<{ modified: boolean; etag?: string }>;
  deleteRoom(code: string): Promise<void>;
  getCreateReceipt(requestId: string): Promise<StoredCreateReceipt | null>;
  saveCreateReceiptIfNew(requestId: string, receipt: StoredCreateReceipt): Promise<boolean>;
  withRoomLock?<T>(code: string, fn: () => Promise<T>): Promise<T>;
}

function parseBlobsCtx(raw: unknown): { edgeURL?: string; apiURL?: string; url?: string } | null {
  if (!raw) return null;
  if (typeof raw === 'object') {
    return raw as { edgeURL?: string; apiURL?: string; url?: string };
  }
  if (typeof raw === 'string') {
    try {
      return JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as {
        edgeURL?: string;
        apiURL?: string;
        url?: string;
      };
    } catch {
      return null;
    }
  }
  return null;
}

function isLocalUrl(u?: string): boolean {
  if (!u) return false;
  return (
    u.startsWith('http://localhost:') ||
    u.startsWith('http://127.0.0.1:') ||
    u.startsWith('http://[::1]:')
  );
}

function resolveProjectRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (existsSync(join(dir, 'netlify.toml'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

function getNetlifyEnv(key: string): string | undefined {
  const netlifyGlobal = (
    globalThis as { Netlify?: { env?: { get?: (k: string) => string | undefined } } }
  ).Netlify;
  const fromNetlify = netlifyGlobal?.env?.get?.(key);
  if (fromNetlify !== undefined) return fromNetlify;
  return process.env[key];
}

function isLocalNetlifyBlobsDev(storeClient?: {
  edgeURL?: string;
  apiURL?: string;
  uncachedEdgeURL?: string;
}): boolean {
  if (getNetlifyEnv('NETLIFY_LOCAL') === 'true' || getNetlifyEnv('NETLIFY_DEV') === 'true') {
    return true;
  }
  if (
    storeClient &&
    (isLocalUrl(storeClient.edgeURL) ||
      isLocalUrl(storeClient.apiURL) ||
      isLocalUrl(storeClient.uncachedEdgeURL))
  ) {
    return true;
  }
  const fromGlobal = parseBlobsCtx(
    (globalThis as { netlifyBlobsContext?: unknown }).netlifyBlobsContext
  );
  if (
    fromGlobal &&
    (isLocalUrl(fromGlobal.edgeURL) || isLocalUrl(fromGlobal.apiURL) || isLocalUrl(fromGlobal.url))
  ) {
    return true;
  }
  const fromEnv = parseBlobsCtx(getNetlifyEnv('NETLIFY_BLOBS_CONTEXT'));
  if (
    fromEnv &&
    (isLocalUrl(fromEnv.edgeURL) || isLocalUrl(fromEnv.apiURL) || isLocalUrl(fromEnv.url))
  ) {
    return true;
  }
  return false;
}

/**
 * Local `netlify dev` runs `@netlify/blobs/server`, whose file-backed PUT handler
 * checks `if-match` before `await req.arrayBuffer()` / `fs.rename()`. Serializing
 * per-room writes locally avoids that dev-server TOCTOU race without affecting
 * production Netlify Blobs (where conditional writes are natively atomic).
 */
async function withLocalDevKeyLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
  const lockDir = join(resolveProjectRoot(), '.netlify', 'dev-locks');
  await mkdir(lockDir, { recursive: true });
  const lockPath = join(lockDir, `${code}.lock`);

  const deadline = Date.now() + 8_000;
  while (true) {
    try {
      const handle = await open(lockPath, 'wx');
      await handle.close();
      try {
        return await fn();
      } finally {
        await unlink(lockPath).catch(() => {});
      }
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code !== 'EEXIST') {
        throw err;
      }
      // Recover from any crashed process lock older than 5s
      try {
        const info = await stat(lockPath);
        if (Date.now() - info.mtimeMs > 5_000) {
          await unlink(lockPath).catch(() => {});
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for local dev lock on room ${code}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10 + Math.floor(Math.random() * 10)));
    }
  }
}

function roomKey(code: string): string {
  return `room:${code}`;
}

function createReceiptKey(requestId: string): string {
  return `idem:create:${requestId}`;
}

export function createNetlifyRoomBlobStore(): RoomBlobStore {
  const store = getStore({
    name: ROOM_STORE_NAME,
    consistency: 'strong',
  });

  return {
    async getRoomWithEtag(code: string): Promise<RoomWithEtag | null> {
      const result = await store.getWithMetadata(roomKey(code), {
        type: 'json',
        consistency: 'strong',
      });
      if (!result || !result.data || !result.etag) {
        return null;
      }
      return {
        room: result.data as StoredRoom,
        etag: result.etag,
      };
    },

    async createRoomIfNew(code: string, room: StoredRoom): Promise<{ created: boolean; etag?: string }> {
      const res = await store.setJSON(roomKey(code), room, {
        onlyIfNew: true,
      });
      return { created: res.modified, etag: res.etag };
    },

    async updateRoomIfMatch(
      code: string,
      room: StoredRoom,
      etag: string
    ): Promise<{ modified: boolean; etag?: string }> {
      const res = await store.setJSON(roomKey(code), room, {
        onlyIfMatch: etag,
      });
      return { modified: res.modified, etag: res.etag };
    },

    async deleteRoom(code: string): Promise<void> {
      await store.delete(roomKey(code));
    },

    async getCreateReceipt(requestId: string): Promise<StoredCreateReceipt | null> {
      const data = await store.get(createReceiptKey(requestId), {
        type: 'json',
        consistency: 'strong',
      });
      return (data as StoredCreateReceipt | null) ?? null;
    },

    async saveCreateReceiptIfNew(
      requestId: string,
      receipt: StoredCreateReceipt
    ): Promise<boolean> {
      const res = await store.setJSON(createReceiptKey(requestId), receipt, {
        onlyIfNew: true,
      });
      return res.modified;
    },

    async withRoomLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
      const storeClient = (
        store as unknown as {
          client?: { edgeURL?: string; apiURL?: string; uncachedEdgeURL?: string };
        }
      ).client;
      if (!isLocalNetlifyBlobsDev(storeClient)) {
        return fn();
      }
      return withLocalDevKeyLock(code, fn);
    },
  };
}

/**
 * Deterministic in-memory CAS store used exclusively by automated Vitest tests
 * to verify atomic conditional writes, ETag conflicts, and concurrent mutations.
 */
export class InMemoryCasBlobStore implements RoomBlobStore {
  private readonly records = new Map<string, { raw: string; etag: string }>();
  private seq = 0;
  public conflictCount = 0;

  private nextEtag(): string {
    this.seq += 1;
    return `etag-${this.seq}`;
  }

  async getRoomWithEtag(code: string): Promise<RoomWithEtag | null> {
    const rec = this.records.get(roomKey(code));
    if (!rec) return null;
    return {
      room: JSON.parse(rec.raw) as StoredRoom,
      etag: rec.etag,
    };
  }

  async createRoomIfNew(code: string, room: StoredRoom): Promise<{ created: boolean; etag?: string }> {
    const key = roomKey(code);
    if (this.records.has(key)) {
      this.conflictCount += 1;
      return { created: false };
    }
    const etag = this.nextEtag();
    this.records.set(key, { raw: JSON.stringify(room), etag });
    return { created: true, etag };
  }

  async updateRoomIfMatch(
    code: string,
    room: StoredRoom,
    etag: string
  ): Promise<{ modified: boolean; etag?: string }> {
    const key = roomKey(code);
    const current = this.records.get(key);
    if (!current || current.etag !== etag) {
      this.conflictCount += 1;
      return { modified: false };
    }
    const nextEtag = this.nextEtag();
    this.records.set(key, { raw: JSON.stringify(room), etag: nextEtag });
    return { modified: true, etag: nextEtag };
  }

  async deleteRoom(code: string): Promise<void> {
    this.records.delete(roomKey(code));
  }

  async getCreateReceipt(requestId: string): Promise<StoredCreateReceipt | null> {
    const rec = this.records.get(createReceiptKey(requestId));
    if (!rec) return null;
    return JSON.parse(rec.raw) as StoredCreateReceipt;
  }

  async saveCreateReceiptIfNew(requestId: string, receipt: StoredCreateReceipt): Promise<boolean> {
    const key = createReceiptKey(requestId);
    if (this.records.has(key)) {
      return false;
    }
    this.records.set(key, { raw: JSON.stringify(receipt), etag: this.nextEtag() });
    return true;
  }

  /** Test helper to inspect raw stored JSON without public projection */
  public inspectRawRoom(code: string): StoredRoom | null {
    const rec = this.records.get(roomKey(code));
    return rec ? (JSON.parse(rec.raw) as StoredRoom) : null;
  }
}
