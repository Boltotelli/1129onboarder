const snowflake = /^\d{17,20}$/;
export const noMentions = { parse: [] };
export const administrator = 8n;

export function credentials(env) {
  const application = env.DISCORD_APPLICATION_ID?.trim();
  const guild = env.DISCORD_GUILD_ID?.trim();
  const token = env.DISCORD_BOT_TOKEN?.trim();
  if (!snowflake.test(application) || !snowflake.test(guild) || !token) {
    throw new Error('Configure DISCORD_APPLICATION_ID, DISCORD_GUILD_ID and DISCORD_BOT_TOKEN.');
  }
  return { application, guild, token };
}

export function config(env) {
  const channel = env.WELCOME_CHANNEL_ID?.trim();
  const guest = env.GUEST_ROLE_ID?.trim();
  const alliances = (env.ALLIANCE_ROLE_IDS ?? '').split(',').map((id) => id.trim());
  if (![channel, guest, ...alliances].every((id) => snowflake.test(id)) ||
      alliances.length > 25 || new Set([guest, ...alliances]).size !== alliances.length + 1) {
    throw new Error('Configure the welcome channel, one guest role and 1–25 distinct alliance roles.');
  }
  const auth = credentials(env);
  if ([guest, ...alliances].includes(auth.guild)) {
    throw new Error('The @everyone role cannot be configured.');
  }
  return { ...auth, channel, guest, alliances };
}

export function discordApi(token, send = fetch) {
  return async (method, path, body, webhook = false) => {
    const headers = new Headers({ 'User-Agent': 'DiscordBot (https://discord.com, 1.0.0)' });
    if (!webhook) headers.set('Authorization', `Bot ${token}`);
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    const response = await send(`https://discord.com/api/v10${path}`, {
      method, headers, signal: AbortSignal.timeout(5000),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      const code = Number.isInteger(detail?.code) ? detail.code : undefined;
      const suffix = code === undefined ? '' : `, Discord code ${code}`;
      throw Object.assign(new Error(`Discord API ${method} returned ${response.status}${suffix}.`), { code });
    }
    return response.status === 204 ? undefined : response.json();
  };
}

export const welcomeCommand = {
  name: 'welcome',
  description: 'Manage the 1129 welcome panel.',
  default_member_permissions: administrator.toString(),
  options: [{ type: 1, name: 'setup', description: 'Post or update the panel in #welcome.' }],
};
