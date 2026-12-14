import { Buffer } from 'node:buffer';
import { createPublicKey, verify as verifySignature } from 'node:crypto';

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const HEX_64_BYTES = /^[0-9a-fA-F]{128}$/;
const HEX_32_BYTES = /^[0-9a-fA-F]{64}$/;

export interface DiscordSignatureInput {
  signature: string | undefined;
  timestamp: string | undefined;
  rawBody: Buffer | undefined;
  publicKey: string | undefined;
  nowMs?: number;
  maxAgeMs?: number;
}

/** Verifies Discord's Ed25519 signature over timestamp + exact raw request bytes. */
export function verifyDiscordInteractionSignature(input: DiscordSignatureInput): boolean {
  const {
    signature,
    timestamp,
    rawBody,
    publicKey,
    nowMs = Date.now(),
    maxAgeMs = 5 * 60 * 1000,
  } = input;

  if (!signature || !timestamp || !rawBody || !Buffer.isBuffer(rawBody) || !publicKey) return false;
  if (!HEX_64_BYTES.test(signature) || !HEX_32_BYTES.test(publicKey)) return false;
  if (!/^\d{1,12}$/.test(timestamp)) return false;

  const timestampMs = Number(timestamp) * 1000;
  if (!Number.isSafeInteger(timestampMs) || timestampMs > nowMs + 30_000 || nowMs - timestampMs > maxAgeMs) {
    return false;
  }

  try {
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(publicKey, 'hex')]),
      format: 'der',
      type: 'spki',
    });
    const message = Buffer.concat([Buffer.from(timestamp, 'utf8'), rawBody]);
    return verifySignature(null, message, key, Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

export function discordInteractionResponse(body: unknown): {
  type: 1;
} | {
  type: 4;
  data: { content: string };
} {
  if (body && typeof body === 'object' && (body as { type?: unknown }).type === 1) {
    return { type: 1 };
  }
  return { type: 4, data: { content: 'Jarvis Enterprises Command Received.' } };
}

/** True only for Discord's /status application-command interaction. */
export function isDiscordStatusCommand(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const interaction = body as { type?: unknown; data?: { name?: unknown } };
  return interaction.type === 2 && interaction.data?.name === 'status';
}
