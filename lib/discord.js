export const snowflake = /^\d{17,20}$/;
export const noMentions = { parse: [] };
export const administrator = 8n;
export const setupPermissions = (1n << 5n) | (1n << 28n);

export function validSettings({ channel, guest, alliances }, guild) {
  return Array.isArray(alliances) && alliances.length >= 1 && alliances.length <= 25 &&
    [channel, guest, ...alliances].every((id) => typeof id === 'string' && snowflake.test(id)) &&
    ![guest, ...alliances].includes(guild) && new Set([guest, ...alliances]).size === alliances.length + 1;
}

export function legacySettings(env, guild) {
  const settings = {
    channel: env.WELCOME_CHANNEL_ID?.trim(),
    guest: env.GUEST_ROLE_ID?.trim(),
    alliances: (env.ALLIANCE_ROLE_IDS ?? '').split(',').map((id) => id.trim()),
  };
  return env.DISCORD_GUILD_ID?.trim() === guild && validSettings(settings, guild) ? settings : null;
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
  default_member_permissions: setupPermissions.toString(),
  options: [{ type: 1, name: 'setup', description: 'Choose the welcome channel, guest role and alliance roles.' }],
};
