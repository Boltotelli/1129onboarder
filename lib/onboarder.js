import { createPublicKey, verify } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { administrator, discordApi, legacySettings, noMentions, setupPermissions, snowflake, validSettings } from './discord.js';

const buttons = [
  { type: 2, style: 1, custom_id: '1129:ingame-name', label: 'Ingame Name' },
  { type: 2, style: 1, custom_id: '1129:alliance', label: 'Alliance' },
  { type: 2, style: 2, custom_id: '1129:guest', label: 'Guest' },
];
const nameForm = '1129:ingame-name-form';
const setupForm = '1129:setup';
const allianceMenu = '1129:alliance-select';
const ephemeral = 64;
const privilegedRolePermissions = administrator | setupPermissions;

function signed(request, raw, publicKey) {
  const signature = request.headers.get('x-signature-ed25519') ?? '';
  const timestamp = request.headers.get('x-signature-timestamp') ?? '';
  if (!/^[a-f0-9]{128}$/i.test(signature) || !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() - Number(timestamp) * 1000) > 300_000) return false;
  const key = createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKey, 'hex')]),
    format: 'der', type: 'spki',
  });
  return verify(null, Buffer.concat([Buffer.from(timestamp), raw]), key, Buffer.from(signature, 'hex'));
}

function message(content, components = []) {
  return { content, components, allowed_mentions: noMentions };
}

function privateMessage(content) {
  return Response.json({ type: 4, data: { ...message(content), flags: ephemeral } });
}

function nicknameModal() {
  return Response.json({
    type: 9,
    data: {
      custom_id: nameForm,
      title: 'Set your ingame name',
      components: [{
        type: 18,
        label: 'Ingame Name',
        component: { type: 4, custom_id: 'ingame-name', style: 1, min_length: 1, max_length: 32, required: true },
      }],
    },
  });
}

function setupModal() {
  return Response.json({
    type: 9,
    data: {
      custom_id: setupForm,
      title: 'Configure Welcome to 1129',
      components: [
        {
          type: 18, label: 'Welcome channel',
          component: { type: 8, custom_id: 'welcome-channel', channel_types: [0], required: true },
        },
        {
          type: 18, label: 'Guest role',
          component: { type: 6, custom_id: 'guest-role', required: true },
        },
        {
          type: 18, label: 'Alliance roles', description: 'Select every role that members may assign to themselves.',
          component: { type: 6, custom_id: 'alliance-roles', max_values: 25, required: true },
        },
      ],
    },
  });
}

function modalField(data, field) {
  const components = data.components ?? [];
  return components.flatMap((item) => item.components ?? [item.component ?? item])
    .find((item) => item?.custom_id === field);
}

async function guildRoles(api, settings) {
  const roles = await api('GET', `/guilds/${settings.guild}/roles`);
  return new Map(roles.map((role) => [role.id, role]));
}

function selfAssignable(role, guild) {
  return role && role.id !== guild && !role.managed &&
    (BigInt(role.permissions ?? '0') & privilegedRolePermissions) === 0n;
}

function isAbove(role, target) {
  return role.position > target.position ||
    (role.position === target.position && BigInt(role.id) < BigInt(target.id));
}

async function publishPanel(api, settings) {
  const path = `/channels/${settings.channel}`;
  const panel = message('Welcome to 1129', [{ type: 1, components: buttons }]);
  let query = 'limit=100';
  while (true) {
    const page = await api('GET', `${path}/messages?${query}`);
    const existing = page.find((post) => post.author?.id === settings.application &&
      post.components?.some((row) => row.components?.some((item) => item.custom_id === buttons[0].custom_id)));
    if (existing) {
      const post = await api('PATCH', `${path}/messages/${existing.id}`, panel);
      return post.id;
    }
    if (page.length < 100) {
      const post = await api('POST', `${path}/messages`, {
        ...panel, nonce: `w${settings.channel}`, enforce_nonce: true,
      });
      return post.id;
    }
    query = `limit=100&before=${page.at(-1).id}`;
  }
}

export async function handleInteraction(request, { defer, store, env = process.env, send = fetch }) {
  const publicKey = env.DISCORD_PUBLIC_KEY?.trim() ?? '';
  if (!/^[a-f0-9]{64}$/i.test(publicKey)) {
    console.error('DISCORD_PUBLIC_KEY is missing or invalid.');
    return new Response('Endpoint configuration error', { status: 503 });
  }
  const raw = Buffer.from(await request.arrayBuffer());
  if (!signed(request, raw, publicKey)) return new Response('Invalid signature', { status: 401 });
  let interaction;
  try {
    interaction = JSON.parse(raw.toString('utf8'));
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }
  if (interaction?.type === 1) return Response.json({ type: 1 });

  const application = interaction?.application_id;
  const guild = interaction?.guild_id;
  const user = interaction?.member?.user?.id;
  if (![application, guild, user].every((id) => typeof id === 'string' && snowflake.test(id)) ||
      (env.DISCORD_APPLICATION_ID?.trim() && env.DISCORD_APPLICATION_ID.trim() !== application) ||
      (env.DISCORD_GUILD_ID?.trim() && env.DISCORD_GUILD_ID.trim() !== guild)) {
    return privateMessage('This action is only available on server 1129.');
  }
  const token = env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return privateMessage('The welcome bot needs configuration. Contact a server admin.');

  const api = discordApi(token, send);
  function background(work) {
    const replyPath = `/webhooks/${application}/${interaction.token}/messages/@original`;
    defer((async () => {
      let result;
      try {
        result = await work();
      } catch (error) {
        console.error('Welcome action failed:', error.message);
        result = message('The action could not be completed. Try again or contact a server admin.');
      }
      try {
        try {
          await api('PATCH', replyPath, result, true);
        } catch (error) {
          // A fast REST action can finish before the deferred reply exists.
          if (![10008, 10015].includes(error.code)) throw error;
          await delay(500);
          await api('PATCH', replyPath, result, true);
        }
      } catch (error) {
        console.error('Could not deliver welcome response:', error.message);
      }
    })());
    return Response.json({ type: 5, data: { flags: ephemeral } });
  }

  const data = interaction.data ?? {};
  const permissions = BigInt(interaction.member.permissions ?? '0');
  const isAdmin = (permissions & administrator) !== 0n;
  const canConfigure = isAdmin || (permissions & setupPermissions) === setupPermissions;
  const setupDenied = 'Welcome setup requires Manage Server and Manage Roles.';
  if (interaction.type === 2 && data.name === 'welcome' && data.options?.[0]?.name === 'setup') {
    return canConfigure ? setupModal() : privateMessage(setupDenied);
  }
  if (interaction.type === 5 && data.custom_id === setupForm) {
    if (!canConfigure) return privateMessage(setupDenied);
    const selected = {
      channel: modalField(data, 'welcome-channel')?.values?.[0],
      guest: modalField(data, 'guest-role')?.values?.[0],
      alliances: modalField(data, 'alliance-roles')?.values,
    };
    if (!validSettings(selected, guild)) {
      return privateMessage('Choose a text channel, a guest role and 1–25 different alliance roles.');
    }
    return background(async () => {
      const settings = { ...selected, guild, application };
      const [channel, roles] = await Promise.all([
        api('GET', `/channels/${settings.channel}`), guildRoles(api, settings),
      ]);
      if (channel.guild_id !== guild || channel.type !== 0) {
        return message('Choose a text channel on this server.');
      }
      const selectedRoles = [settings.guest, ...settings.alliances].map((id) => roles.get(id));
      if (!selectedRoles.every((role) => selfAssignable(role, guild))) {
        return message('Choose roles without Administrator, Manage Server or Manage Roles permissions. Integration roles are unavailable.');
      }
      const ownRoles = (interaction.member.roles ?? []).map((id) => roles.get(id)).filter(Boolean);
      if (!isAdmin && !selectedRoles.every((target) => ownRoles.some((role) => isAbove(role, target)))) {
        return message('Choose guest and alliance roles below your highest server role.');
      }
      const post = await publishPanel(api, settings);
      await store.write(application, guild, selected);
      return message(`Welcome setup saved: https://discord.com/channels/${guild}/${settings.channel}/${post}`);
    });
  }

  const channelId = interaction.channel_id ?? interaction.channel?.id;
  const withSettings = (work) => background(async () => {
    const current = await store?.read(application, guild) ?? legacySettings(env, guild);
    if (!current || !validSettings(current, guild) || channelId !== current.channel) {
      return message('Open the current welcome message or ask a server administrator to run /welcome setup.');
    }
    return work({ ...current, application, guild });
  });
  const memberPath = `/guilds/${guild}/members/${user}`;
  if (interaction.type === 3 && data.custom_id === buttons[0].custom_id) return nicknameModal();
  if (interaction.type === 5 && data.custom_id === nameForm) {
    const nick = modalField(data, 'ingame-name')?.value?.trim() ?? '';
    if (!nick || nick.length > 32) return privateMessage('Enter an ingame name of 1–32 characters.');
    return withSettings(async () => {
      await api('PATCH', memberPath, { nick });
      return message('Your server nickname was updated.');
    });
  }
  if (interaction.type === 3 && data.custom_id === buttons[1].custom_id) {
    return withSettings(async (settings) => {
      const roles = await guildRoles(api, settings);
      const options = settings.alliances.filter((id) => selfAssignable(roles.get(id), guild))
        .map((id) => ({ label: roles.get(id).name, value: id }));
      if (!options.length) return message('There are no available alliance roles. Contact a server admin.');
      return message('Choose your alliance.', [{
        type: 1,
        components: [{ type: 3, custom_id: allianceMenu, placeholder: 'Select your alliance', options }],
      }]);
    });
  }
  if (interaction.type === 3 && data.custom_id === allianceMenu) {
    const selected = data.values?.[0];
    return withSettings(async (settings) => {
      if (!settings.alliances.includes(selected)) return message('Open Alliance to see the current options.');
      const [current, rolesById] = await Promise.all([api('GET', memberPath), guildRoles(api, settings)]);
      if (!selfAssignable(rolesById.get(selected), guild)) return message('This alliance role is unavailable.');
      const roles = current.roles.filter((id) => !settings.alliances.includes(id));
      await api('PATCH', memberPath, { roles: [...roles, selected] });
      return message('Your alliance role was updated.');
    });
  }
  if (interaction.type === 3 && data.custom_id === buttons[2].custom_id) {
    return withSettings(async (settings) => {
      const roles = await guildRoles(api, settings);
      if (!selfAssignable(roles.get(settings.guest), guild)) return message('The guest role is unavailable.');
      await api('PUT', `${memberPath}/roles/${settings.guest}`);
      return message('You have the guest role.');
    });
  }
  return privateMessage('Open the welcome panel in #welcome to use this action.');
}
