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
  await api('POST', `/applications/${application.id}/guilds/${guild}/commands`, welcomeCommand);
  console.log('Registered /welcome setup on the configured Discord server.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
