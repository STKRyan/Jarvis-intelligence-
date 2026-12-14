import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'node:test';
import {
  discordInteractionResponse,
  isDiscordStatusCommand,
  verifyDiscordInteractionSignature,
} from '../discord-signature.ts';

const { publicKey: publicKeyObject, privateKey } = generateKeyPairSync('ed25519');
const publicKey = (publicKeyObject.export({ format: 'der', type: 'spki' }) as Buffer).subarray(-32).toString('hex');

function signedRequest(body: Buffer, timestamp = String(Math.floor(Date.now() / 1000))) {
  const message = Buffer.concat([Buffer.from(timestamp), body]);
  return {
    signature: sign(null, message, privateKey).toString('hex'),
    timestamp,
    rawBody: body,
    publicKey,
  };
}

test('accepts a valid Discord Ed25519 signature', () => {
  const body = Buffer.from('{"type":1}', 'utf8');
  assert.equal(verifyDiscordInteractionSignature(signedRequest(body)), true);
});

test('rejects an invalid signature', () => {
  const body = Buffer.from('{"type":1}', 'utf8');
  const request = signedRequest(body);
  request.signature = '00'.repeat(64);
  assert.equal(verifyDiscordInteractionSignature(request), false);
});

test('rejects missing signature headers and malformed timestamps', () => {
  const body = Buffer.from('{"type":1}', 'utf8');
  const request = signedRequest(body);
  assert.equal(verifyDiscordInteractionSignature({ ...request, signature: undefined }), false);
  assert.equal(verifyDiscordInteractionSignature({ ...request, timestamp: 'not-a-timestamp' }), false);
});

test('rejects stale timestamps', () => {
  const body = Buffer.from('{"type":1}', 'utf8');
  const staleTimestamp = String(Math.floor(Date.now() / 1000) - 600);
  assert.equal(verifyDiscordInteractionSignature(signedRequest(body, staleTimestamp)), false);
});

test('preserves Discord PING response', () => {
  assert.deepEqual(discordInteractionResponse({ type: 1 }), { type: 1 });
});

test('recognizes only the Discord /status application command', () => {
  assert.equal(isDiscordStatusCommand({ type: 2, data: { name: 'status' } }), true);
  assert.equal(isDiscordStatusCommand({ type: 1, data: { name: 'status' } }), false);
  assert.equal(isDiscordStatusCommand({ type: 2, data: { name: 'help' } }), false);
});
