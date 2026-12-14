import { Readable } from 'node:stream';
import { Client, GatewayIntentBits } from 'discord.js';
import prism from 'prism-media';
import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  EndBehaviorType,
  entersState,
  generateDependencyReport,
  getVoiceConnection,
  joinVoiceChannel,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnectionStatus,
} from '@discordjs/voice';

const JARVIS_APPLICATION_ID = '1581413296446378006';
const JARVIS_VOICE_CHANNEL_ID = '1575642619349041244';
const READY_TIMEOUT_MS = 20_000;
const CONNECT_TIMEOUT_MS = 15_000;
const TEST_TONE_SAMPLE_RATE = 48_000;
const TEST_TONE_DURATION_MS = 1_200;

const voiceClient = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

let loginStarted = false;
const voiceConnectInFlight = new Map<string, Promise<void>>();
type IncomingAudioHandler = (input: { guildId: string; userId: string; pcm16k: Buffer }) => Promise<void> | void;
let incomingAudioHandler: IncomingAudioHandler | null = null;
const activeReceivers = new Set<string>();
const attachedReceiverGuilds = new Set<string>();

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
  if (attachedReceiverGuilds.has(guildId)) return;
  const connection = getVoiceConnection(guildId);
  if (!connection) return;
  attachedReceiverGuilds.add(guildId);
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
    const finish = () => {
      activeReceivers.delete(key);
      if (!incomingAudioHandler || totalBytes < 48_000 * 2 * 0.4) return;
      const pcm16k = downsample48kStereoTo16kMono(Buffer.concat(chunks));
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

export async function playJarvisVoiceAudio(guildId: string, wav: Buffer): Promise<void> {
  const connection = getVoiceConnection(guildId);
  if (!connection || connection.state.status !== VoiceConnectionStatus.Ready) {
    throw new Error('Jarvis is not connected to a ready Discord voice channel.');
  }
  const player = createAudioPlayer();
  connection.subscribe(player);
  const resource = createAudioResource(Readable.from([wav]), { inputType: StreamType.Arbitrary });
  player.play(resource);
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Discord voice playback timed out.')), 30_000);
    player.once(AudioPlayerStatus.Idle, () => { clearTimeout(timeout); resolve(); });
    player.once('error', (error) => { clearTimeout(timeout); reject(error); });
  });
}
let resolveClientReady!: () => void;
const clientReady = new Promise<void>((resolve) => {
  resolveClientReady = resolve;
});
voiceClient.once('clientReady', () => {
  console.info(`[discord-voice] Jarvis Gateway online as ${voiceClient.user?.tag ?? 'unknown'}.`);
  console.info('[discord-voice] Audio dependency report:', generateDependencyReport());
  resolveClientReady();
});
voiceClient.on('voiceStateUpdate', (oldState, newState) => {
  if (newState.id !== voiceClient.user?.id) return;
  console.info('[discord-voice] Gateway voice-state handshake:', {
    guildId: newState.guild.id,
    channelId: newState.channelId,
    sessionChanged: oldState.sessionId !== newState.sessionId,
    selfMute: newState.selfMute,
    selfDeaf: newState.selfDeaf,
  });
});
voiceClient.on('error', (error) => {
  console.error('[discord-voice] Gateway client error:', error.message);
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

function attachConnectionDiagnostics(guildId: string, connection: ReturnType<typeof joinVoiceChannel>): void {
  connection.on('stateChange', (oldState, newState) => {
    console.info('[discord-voice] Connection state:', {
      guildId,
      from: oldState.status,
      to: newState.status,
    });
  });
  connection.on('debug', (message) => {
    console.debug('[discord-voice] Transport debug:', message);
  });
  connection.on('error', (error) => {
    console.error('[discord-voice] Connection error:', { guildId, message: error.message });
  });
}

export async function connectJarvisVoice(guildId: string): Promise<void> {
  if (!/^\d{17,20}$/.test(guildId)) {
    throw new Error('Discord did not provide a valid server ID for this /join request.');
  }

  // Discord can deliver duplicate /join interactions. Never tear down a live
  // signalling/connecting session just because another request arrived.
  const inFlight = voiceConnectInFlight.get(guildId);
  if (inFlight) {
    console.info('[discord-voice] Joining already in progress; sharing the existing handshake:', { guildId });
    return inFlight;
  }

  const attempt = connectJarvisVoiceOnce(guildId);
  voiceConnectInFlight.set(guildId, attempt);
  try {
    await attempt;
  } finally {
    if (voiceConnectInFlight.get(guildId) === attempt) {
      voiceConnectInFlight.delete(guildId);
    }
  }
}

async function connectJarvisVoiceOnce(guildId: string): Promise<void> {
  await waitForGatewayReady();
  const guild = await voiceClient.guilds.fetch(guildId);
  const channel = await guild.channels.fetch(JARVIS_VOICE_CHANNEL_ID);

  if (!channel || !channel.isVoiceBased() || channel.guildId !== guild.id) {
    throw new Error('The configured Jarvis voice channel was not found as a voice channel in this server.');
  }

  let connection = getVoiceConnection(guild.id);
  if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) {
    console.info('[discord-voice] Reusing existing voice connection instead of restarting handshake:', {
      guildId,
      channelId: JARVIS_VOICE_CHANNEL_ID,
      connectionStatus: connection.state.status,
    });
  } else {
    connection = joinVoiceChannel({
      channelId: JARVIS_VOICE_CHANNEL_ID,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: false,
      selfMute: false,
    });
    attachConnectionDiagnostics(guild.id, connection);
    console.info('[discord-voice] Created one voice connection; awaiting Discord voice handshake:', {
      guildId,
      channelId: JARVIS_VOICE_CHANNEL_ID,
      initialState: connection.state.status,
    });
  }

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, CONNECT_TIMEOUT_MS);
    attachAudioReceiver(guild.id);
    console.info('[discord-voice] Voice connection Ready:', {
      guildId: guild.id,
      channelId: JARVIS_VOICE_CHANNEL_ID,
      connectionStatus: connection.state.status,
    });
  } catch (error) {
    const state = connection.state;
    const reason = error instanceof Error ? error.message : 'Unknown voice connection error.';
    const stateDetails = {
      guildId: guild.id,
      channelId: JARVIS_VOICE_CHANNEL_ID,
      lastConnectionState: state.status,
      stateDetail: state.status === VoiceConnectionStatus.Signalling
        ? 'Waiting for Discord voice server signalling to complete.'
        : state.status === VoiceConnectionStatus.Connecting
          ? 'Voice server signalling completed; waiting for the UDP transport and voice WebSocket to become Ready.'
          : 'Connection did not reach Ready before the timeout.',
      reason,
    };
    console.error('[discord-voice] Voice handshake timeout; preserving connection for recovery and diagnostics:', stateDetails);
    // Do not destroy on timeout. @discordjs/voice owns reconnect transitions;
    // a later /join should observe and reuse this connection, not restart it.
    throw new Error(`Jarvis voice handshake timed out in ${state.status}: ${reason}`);
  }
}

function createLowVolumeTestTone(): Buffer {
  const frameCount = Math.floor(TEST_TONE_SAMPLE_RATE * TEST_TONE_DURATION_MS / 1000);
  const pcm = Buffer.alloc(frameCount * 2 * 2);
  const amplitude = 0.12 * 0x7fff;
  const frequencyHz = 440;

  for (let frame = 0; frame < frameCount; frame += 1) {
    const envelope = Math.min(1, frame / 2_400, (frameCount - frame) / 2_400);
    const sample = Math.round(Math.sin(2 * Math.PI * frequencyHz * frame / TEST_TONE_SAMPLE_RATE) * amplitude * Math.max(0, envelope));
    pcm.writeInt16LE(sample, frame * 4);
    pcm.writeInt16LE(sample, frame * 4 + 2);
  }
  return pcm;
}

/**
 * Plays a short, low-volume synthetic tone through the existing locked voice
 * connection. This isolates Discord output from the speech-generation path.
 */
export async function playJarvisVoiceTestTone(guildId: string): Promise<void> {
  const connection = getVoiceConnection(guildId);
  if (!connection || connection.state.status !== VoiceConnectionStatus.Ready) {
    throw new Error('Jarvis is not Ready in voice. Run /join first.');
  }

  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Stop },
  });
  player.on('stateChange', (oldState, newState) => {
    console.info('[discord-voice] Audio player state:', {
      guildId,
      from: oldState.status,
      to: newState.status,
    });
  });
  player.on('debug', (message) => {
    console.debug('[discord-voice] Audio player debug:', message);
  });
  player.on('error', (error) => {
    console.error('[discord-voice] Audio player error:', {
      guildId,
      message: error.message,
      resourceMetadata: error.resource.metadata,
    });
  });

  const pcm = createLowVolumeTestTone();
  const resource = createAudioResource(Readable.from([pcm]), {
    inputType: StreamType.Raw,
    metadata: { purpose: 'voice-diagnostic-test-tone', sampleRate: TEST_TONE_SAMPLE_RATE },
  });
  resource.playStream.on('error', (error) => {
    console.error('[discord-voice] Audio resource stream error:', { guildId, message: error.message });
  });

  const subscription = connection.subscribe(player);
  if (!subscription) {
    throw new Error('Audio player could not subscribe to the existing voice connection.');
  }

  console.info('[discord-voice] Test tone queued:', {
    guildId,
    channelId: JARVIS_VOICE_CHANNEL_ID,
    connectionStatus: connection.state.status,
    subscriptionCreated: true,
    pcmBytes: pcm.byteLength,
    sampleRate: TEST_TONE_SAMPLE_RATE,
    durationMs: TEST_TONE_DURATION_MS,
  });

  try {
    player.play(resource);
    await entersState(player, AudioPlayerStatus.Playing, 5_000);
    console.info('[discord-voice] Test tone is Playing; outbound audio pipeline accepted PCM frames.');
    await entersState(player, AudioPlayerStatus.Idle, 5_000);
    console.info('[discord-voice] Test tone completed; player returned to Idle.');
  } catch (error) {
    player.stop(true);
    const reason = error instanceof Error ? error.message : 'Unknown audio playback error.';
    throw new Error(`Discord test audio did not complete: ${reason}`);
  } finally {
    player.stop(true);
  }
}
