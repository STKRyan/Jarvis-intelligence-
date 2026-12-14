import { Client, GatewayIntentBits } from 'discord.js';
import {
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
    selfDeaf: true,
    selfMute: false,
  });

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, CONNECT_TIMEOUT_MS);
    console.info(`[discord-voice] Connected to locked voice channel ${JARVIS_VOICE_CHANNEL_ID} in guild ${guild.id}.`);
  } catch (error) {
    connection.destroy();
    const reason = error instanceof Error ? error.message : 'Unknown voice connection error.';
    throw new Error(`Jarvis could not establish the voice connection: ${reason}`);
  }
}
