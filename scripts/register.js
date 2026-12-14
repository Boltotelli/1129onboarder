import { discordApi, snowflake, welcomeCommand } from '../lib/discord.js';

try {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) throw new Error('Set DISCORD_BOT_TOKEN in the local .env file.');
  const api = discordApi(token);
  const application = await api('GET', '/applications/@me');
  let guild = process.env.DISCORD_GUILD_ID?.trim();
  if (!guild) {
    const servers = await api('GET', '/users/@me/guilds?limit=2');
    if (servers.length !== 1) {
      throw new Error('Install the app on server 1129 or set DISCORD_GUILD_ID to select a server.');
    }
    [guild] = servers.map(({ id }) => id);
  }
  if (!snowflake.test(guild)) throw new Error('DISCORD_GUILD_ID must be a Discord server ID.');
  const endpoint = process.argv.find((arg) => arg.startsWith('--endpoint='))?.slice('--endpoint='.length);
  if (endpoint) {
    if (application.verify_key?.toLowerCase() !== process.env.DISCORD_PUBLIC_KEY?.trim()?.toLowerCase()) {
      throw new Error('DISCORD_PUBLIC_KEY does not match the Discord bot application.');
    }
    if (application.interactions_endpoint_url && application.interactions_endpoint_url !== endpoint) {
      throw new Error('The Discord application already points to a different interactions endpoint.');
    }
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status !== 401) {
      throw new Error(`Expected the interactions endpoint to return 401 for unsigned requests, got ${response.status}.`);
    }
    const updated = await api('PATCH', '/applications/@me', { interactions_endpoint_url: endpoint });
    if (updated.interactions_endpoint_url !== endpoint) {
      throw new Error('Discord did not save the interactions endpoint.');
    }
    console.log('Discord confirmed the production interactions endpoint.');
  }
  const commands = `/applications/${application.id}/guilds/${guild}/commands`;
  const registered = await api('POST', commands, welcomeCommand);
  const saved = (await api('GET', commands)).find((command) => command.id === registered.id);
  if (!saved?.options?.some((option) => option.name === 'setup')) {
    throw new Error('Discord did not return the registered /welcome setup command.');
  }
  console.log('Registered /welcome setup on the configured Discord server.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
