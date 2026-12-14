import { credentials, discordApi, welcomeCommand } from '../lib/discord.js';

try {
  const { application, guild, token } = credentials(process.env);
  await discordApi(token)('POST', `/applications/${application}/guilds/${guild}/commands`, welcomeCommand);
  console.log('Registered /welcome setup on the configured Discord server.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
