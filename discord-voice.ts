import { Client, GatewayIntentBits } from 'discord.js';
import { Readable } from 'node:stream';
import prism from 'prism-media';
import {
  AudioPlayerStatus,
  EndBehaviorType,
  StreamType,
  createAudioPlayer,
  createAudioResource,
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
  VoiceConnectionStatus,
} from '@discordjs/voice';

const JARVIS_APPLICATION_ID = '1581413296446378006';
const JARVIS_VOICE_CHANNEL_ID = '1575642619349041244';
const READY_TIMEOUT_MS = 20_000;
const CONNECT_TIMEOUT_MS = 15_000;

const voiceClient = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

let loginStarted = false;
type IncomingAudioHandler = (input: { guildId: string; userId: string; pcm16k: Buffer }) => Promise<void> | void;
let incomingAudioHandler: IncomingAudioHandler | null = null;
const activeReceivers = new Set<string>();

export function setIncomingAudioHandler(handler: IncomingAudioHandler): void {
  incomingAudioHandler = handler;
}

function downsample48kStereoTo16kMono(pcm: Buffer): Buffer {
  const frames = Math.floor(pcm.length / 4);
  const output = Buffer.alloc(Math.floor(frames / 3) * 2);
  let out = 0;
  for (let frame = 0; frame + 2 < frames; frame += 3) {
    let total = 0;
    for (let offset = 0; offset < 3; offset += 1) {
      const at = (frame + offset) * 4;
      total += pcm.readInt16LE(at) + pcm.readInt16LE(at + 2);
    }
    output.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(total / 6))), out);
    out += 2;
  }
  return output;
}

function attachAudioReceiver(guildId: string): void {
  const connection = getVoiceConnection(guildId);
  if (!connection) return;
  const receiver = connection.receiver;
  receiver.speaking.on('start', (userId) => {
    if (userId === voiceClient.user?.id) return;
    const key = `${guildId}:${userId}`;
    if (activeReceivers.has(key)) return;
    activeReceivers.add(key);
    const opus = receiver.subscribe(userId, {
      end: { behavior: EndBehaviorType.AfterSilence, duration: 900 },
    });
    const decoder = new prism.opus.Decoder({ rate: 48_000, channels: 2, frameSize: 960 });
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    opus.pipe(decoder);
    decoder.on('data', (chunk: Buffer) => {
      if (totalBytes >= 48_000 * 2 * 12) return;
      chunks.push(Buffer.from(chunk));
      totalBytes += chunk.length;
    });
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      activeReceivers.delete(key);
      if (!incomingAudioHandler || totalBytes < 48_000 * 2 * 0.4) return;
      const pcm16k = downsample48kStereoTo16kMono(Buffer.concat(chunks));
      let energy = 0;
      let peak = 0;
      let clipped = 0;
      const sampleCount = Math.floor(pcm16k.length / 2);
      for (let index = 0; index < sampleCount; index += 1) {
        const value = Math.abs(pcm16k.readInt16LE(index * 2));
        energy += value * value;
        peak = Math.max(peak, value);
        if (value >= 32_700) clipped += 1;
      }
      const rms = sampleCount ? Math.sqrt(energy / sampleCount) : 0;
      const clippingRatio = sampleCount ? clipped / sampleCount : 1;
      if (rms < 180 || clippingRatio > 0.15) {
        console.warn(`[discord-voice] Discarded low-quality audio from ${userId}: RMS=${rms.toFixed(0)}, peak=${peak}, clipped=${(clippingRatio * 100).toFixed(1)}%.`);
        return;
      }
      console.info(`[discord-voice] Received ${(pcm16k.length / 32_000).toFixed(2)}s PCM audio from ${userId}; RMS=${rms.toFixed(0)}.`);
      Promise.resolve(incomingAudioHandler({ guildId, userId, pcm16k })).catch((error: unknown) => {
        console.error('[discord-voice] Incoming audio processing failed:', error instanceof Error ? error.message : 'unknown error');
      });
    };
    decoder.once('end', finish);
    decoder.once('error', (error: Error) => {
      console.warn('[discord-voice] Opus decoder error:', error.message);
      finish();
    });
    opus.once('error', (error: Error) => {
      console.warn('[discord-voice] Incoming Opus stream error:', error.message);
      finish();
    });
  });
}

function wavTo48kStereoPcm(wav: Buffer): Buffer {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Voice generator did not return a PCM WAV file.');
  }
  let offset = 12;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let format = 0;
  let dataOffset = -1;
  let dataLength = 0;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const length = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === 'fmt ' && length >= 16 && start + 16 <= wav.length) {
      format = wav.readUInt16LE(start);
      channels = wav.readUInt16LE(start + 2);
      sampleRate = wav.readUInt32LE(start + 4);
      bitsPerSample = wav.readUInt16LE(start + 14);
    } else if (id === 'data') {
      dataOffset = start;
      dataLength = Math.min(length, wav.length - start);
      break;
    }
    offset = start + length + (length % 2);
  }
  if (format !== 1 || bitsPerSample !== 16 || ![1, 2].includes(channels) || sampleRate < 8_000 || dataOffset < 0) {
    throw new Error('Discord voice playback currently requires 16-bit PCM WAV audio.');
  }
  const sourceFrames = Math.floor(dataLength / (channels * 2));
  if (sourceFrames < 1) throw new Error('Voice generator returned an empty audio payload.');
  const outputFrames = Math.max(1, Math.floor(sourceFrames * 48_000 / sampleRate));
  const output = Buffer.alloc(outputFrames * 4);
  const sample = (frame: number, channel: number) => {
    const safeFrame = Math.min(sourceFrames - 1, Math.max(0, frame));
    const at = dataOffset + (safeFrame * channels + (channels === 1 ? 0 : channel)) * 2;
    return wav.readInt16LE(at);
  };
  for (let frame = 0; frame < outputFrames; frame += 1) {
    const position = frame * sampleRate / 48_000;
    const low = Math.floor(position);
    const fraction = position - low;
    for (let channel = 0; channel < 2; channel += 1) {
      const a = sample(low, channel);
      const b = sample(Math.min(sourceFrames - 1, low + 1), channel);
      const value = Math.round(a + (b - a) * fraction);
      output.writeInt16LE(Math.max(-32768, Math.min(32767, value)), (frame * 2 + channel) * 2);
    }
  }
  const frameBytes = 960 * 2 * 2;
  const paddedLength = Math.ceil(output.length / frameBytes) * frameBytes;
  return paddedLength === output.length ? output : Buffer.concat([output, Buffer.alloc(paddedLength - output.length)]);
}

export async function playJarvisVoiceAudio(guildId: string, wav: Buffer): Promise<void> {
  const connection = getVoiceConnection(guildId);
  if (!connection || connection.state.status !== VoiceConnectionStatus.Ready) {
    throw new Error('Jarvis is not connected to a ready Discord voice channel.');
  }
  const pcm = wavTo48kStereoPcm(wav);
  const encoder = new prism.opus.Encoder({ rate: 48_000, channels: 2, frameSize: 960 });
  const opus = Readable.from([pcm]).pipe(encoder);
  const player = createAudioPlayer();
  connection.subscribe(player);
  const resource = createAudioResource(opus, { inputType: StreamType.Opus });
  const finished = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Discord voice playback timed out.')), 30_000);
    player.once(AudioPlayerStatus.Idle, () => { clearTimeout(timeout); resolve(); });
    player.once('error', (error) => { clearTimeout(timeout); reject(error); });
  });
  player.play(resource);
  await finished;
}

let resolveClientReady!: () => void;
const clientReady = new Promise<void>((resolve) => {
  resolveClientReady = resolve;
});
voiceClient.once('ready', () => {
  console.info(`[discord-voice] Jarvis Gateway online as ${voiceClient.user?.tag ?? 'unknown'}.`);
  resolveClientReady();
});

export function startJarvisVoiceGateway(): void {
  if (loginStarted) return;
  const applicationId = process.env.DISCORD_APPLICATION_ID?.trim();
  const botToken = process.env.DISCORD_BOT_TOKEN?.trim();

  if (applicationId !== JARVIS_APPLICATION_ID || !botToken) {
    console.error('[discord-voice] Gateway login skipped: verify DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN are configured for the approved Jarvis application.');
    return;
  }

  loginStarted = true;
  void voiceClient.login(botToken).catch((error: unknown) => {
    loginStarted = false;
    const message = error instanceof Error ? error.message : 'Discord Gateway login failed.';
    console.error('[discord-voice] Gateway login failed:', message);
  });
}

async function waitForGatewayReady(): Promise<void> {
  if (voiceClient.isReady()) return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      clientReady,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error('Jarvis Discord Gateway did not become ready in time.')), READY_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function connectJarvisVoice(guildId: string): Promise<void> {
  if (!/^\d{17,20}$/.test(guildId)) {
    throw new Error('Discord did not provide a valid server ID for this /join request.');
  }

  await waitForGatewayReady();
  const guild = await voiceClient.guilds.fetch(guildId);
  const channel = await guild.channels.fetch(JARVIS_VOICE_CHANNEL_ID);

  if (!channel || !channel.isVoiceBased() || channel.guildId !== guild.id) {
    throw new Error('The configured Jarvis voice channel was not found as a voice channel in this server.');
  }

  const existing = getVoiceConnection(guild.id);
  if (existing?.state.status === VoiceConnectionStatus.Ready) return;
  existing?.destroy();

  const connection = joinVoiceChannel({
    channelId: JARVIS_VOICE_CHANNEL_ID,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: false,
    selfMute: false,
  });

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, CONNECT_TIMEOUT_MS);
    attachAudioReceiver(guild.id);
    console.info(`[discord-voice] Connected to locked voice channel ${JARVIS_VOICE_CHANNEL_ID} in guild ${guild.id}.`);
  } catch (error) {
    connection.destroy();
    const reason = error instanceof Error ? error.message : 'Unknown voice connection error.';
    throw new Error(`Jarvis could not establish the voice connection: ${reason}`);
  }
}
