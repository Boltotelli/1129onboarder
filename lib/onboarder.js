import { createPublicKey, verify } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { administrator, config, discordApi, noMentions } from './discord.js';

const buttons = [
  { type: 2, style: 1, custom_id: '1129:ingame-name', label: 'Ingame Name' },
  { type: 2, style: 1, custom_id: '1129:alliance', label: 'Alliance' },
  { type: 2, style: 2, custom_id: '1129:guest', label: 'Guest' },
];
const nameForm = '1129:ingame-name-form';
const allianceMenu = '1129:alliance-select';
const ephemeral = 64;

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

function nicknameFrom(data) {
  const components = data.components ?? [];
  return components.flatMap((item) => item.components ?? [item.component ?? item])
    .find((item) => item?.custom_id === 'ingame-name')?.value?.trim() ?? '';
}

async function configuredRoles(api, settings) {
  const roles = await api('GET', `/guilds/${settings.guild}/roles`);
  const byId = new Map(roles.filter((role) => !role.managed).map((role) => [role.id, role]));
  for (const id of [settings.guest, ...settings.alliances]) {
    if (!byId.has(id)) throw new Error('A configured role is missing or managed by an integration.');
  }
  return byId;
}

async function publishPanel(api, settings) {
  const path = `/channels/${settings.channel}`;
  const channel = await api('GET', path);
  if (channel.guild_id !== settings.guild || channel.name !== 'welcome' || channel.type !== 0) {
    return message('The configured channel must be the #welcome text channel on this server.');
  }
  await configuredRoles(api, settings);
  const panel = message('Welcome to 1129', [{ type: 1, components: buttons }]);
  let query = 'limit=100';
  while (true) {
    const page = await api('GET', `${path}/messages?${query}`);
    const existing = page.find((post) => post.author?.id === settings.application &&
      post.components?.some((row) => row.components?.some((item) => item.custom_id === buttons[0].custom_id)));
    if (existing) {
      const post = await api('PATCH', `${path}/messages/${existing.id}`, panel);
      return message(`Welcome message updated: https://discord.com/channels/${settings.guild}/${settings.channel}/${post.id}`);
    }
    if (page.length < 100) {
      const post = await api('POST', `${path}/messages`, {
        ...panel, nonce: `w${settings.channel}`, enforce_nonce: true,
      });
      return message(`Welcome message published: https://discord.com/channels/${settings.guild}/${settings.channel}/${post.id}`);
    }
    query = `limit=100&before=${page.at(-1).id}`;
  }
}

export async function handleInteraction(request, { defer, env = process.env, send = fetch }) {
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

  let settings;
  try {
    settings = config(env);
  } catch (error) {
    console.error(error.message);
    return privateMessage('The welcome bot needs configuration. Contact a server admin.');
  }
  const user = interaction?.member?.user?.id;
  if (interaction?.application_id !== settings.application ||
      interaction.guild_id !== settings.guild || !user) {
    return privateMessage('This action is only available on server 1129.');
  }

  const api = discordApi(settings.token, send);
  function background(work) {
    const replyPath = `/webhooks/${settings.application}/${interaction.token}/messages/@original`;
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
  if (interaction.type === 2 && data.name === 'welcome' && data.options?.[0]?.name === 'setup') {
    if ((BigInt(interaction.member.permissions ?? '0') & administrator) === 0n) {
      return privateMessage('Only server administrators can publish the welcome message.');
    }
    return background(() => publishPanel(api, settings));
  }
  if ((interaction.channel_id ?? interaction.channel?.id) !== settings.channel) {
    return privateMessage('Open the welcome panel in #welcome to use this action.');
  }

  const memberPath = `/guilds/${settings.guild}/members/${user}`;
  if (interaction.type === 3 && data.custom_id === buttons[0].custom_id) return nicknameModal();
  if (interaction.type === 5 && data.custom_id === nameForm) {
    const nick = nicknameFrom(data);
    if (!nick || nick.length > 32) return privateMessage('Enter an ingame name of 1–32 characters.');
    return background(async () => {
      await api('PATCH', memberPath, { nick });
      return message('Your server nickname was updated.');
    });
  }
  if (interaction.type === 3 && data.custom_id === buttons[1].custom_id) {
    return background(async () => {
      const roles = await configuredRoles(api, settings);
      const options = settings.alliances.map((id) => ({ label: roles.get(id).name, value: id }));
      return message('Choose your alliance.', [{
        type: 1,
        components: [{ type: 3, custom_id: allianceMenu, placeholder: 'Select your alliance', options }],
      }]);
    });
  }
  if (interaction.type === 3 && data.custom_id === allianceMenu) {
    const selected = data.values?.[0];
    if (!settings.alliances.includes(selected)) return privateMessage('Open Alliance to see the current options.');
    return background(async () => {
      const current = await api('GET', memberPath);
      const roles = current.roles.filter((id) => !settings.alliances.includes(id));
      await api('PATCH', memberPath, { roles: [...roles, selected] });
      return message('Your alliance role was updated.');
    });
  }
  if (interaction.type === 3 && data.custom_id === buttons[2].custom_id) {
    return background(async () => {
      await api('PUT', `${memberPath}/roles/${settings.guest}`);
      return message('You have the guest role.');
    });
  }
  return privateMessage('Open the welcome panel in #welcome to use this action.');
}
