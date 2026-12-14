import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import { handleInteraction } from '../lib/onboarder.js';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const id = (digit) => String(digit).repeat(18);
const env = {
  DISCORD_APPLICATION_ID: id(1), DISCORD_GUILD_ID: id(2), WELCOME_CHANNEL_ID: id(3),
  GUEST_ROLE_ID: id(4), ALLIANCE_ROLE_IDS: [id(5), id(6)].join(','),
  DISCORD_BOT_TOKEN: 'test-token',
  DISCORD_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'),
};

function signedRequest(payload, { tampered = false, age = 0 } = {}) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000) - age);
  const signature = sign(null, Buffer.from(timestamp + body), privateKey).toString('hex');
  return new Request('https://example.test/api/interactions', {
    method: 'POST',
    body: tampered ? body + ' ' : body,
    headers: { 'x-signature-timestamp': timestamp, 'x-signature-ed25519': signature },
  });
}

const base = {
  application_id: id(1), guild_id: id(2), channel_id: id(3),
  token: 'test-interaction', member: { user: { id: id(7) }, permissions: '0' },
};
const roleList = [
  { id: id(4), name: 'Guest' }, { id: id(5), name: 'AAA' }, { id: id(6), name: 'BBB' },
];
const command = { type: 2, data: { name: 'welcome', options: [{ name: 'setup' }] } };
const admin = { ...base.member, permissions: '8' };

async function invoke(payload, responses = []) {
  const pending = [];
  const calls = [];
  const response = await handleInteraction(signedRequest({ ...base, ...payload }), {
    env,
    defer: (job) => pending.push(job),
    send: async (url, { method, headers, body }) => {
      const path = new URL(url).pathname.replace('/api/v10', '') + new URL(url).search;
      calls.push({ method, path, body: body ? JSON.parse(body) : undefined });
      assert.equal(headers.has('Authorization'), !path.startsWith('/webhooks'));
      assert.ok(responses.length, `Unexpected API call ${method} ${path}`);
      const result = responses.shift();
      return result === null ? new Response(null, { status: 204 }) : Response.json(result);
    },
  });
  await Promise.all(pending);
  assert.equal(responses.length, 0);
  return { result: await response.json(), calls };
}

test('accepts signed Discord PING and rejects tampered or stale requests', async () => {
  for (const options of [{ tampered: true }, { age: 600 }]) {
    const response = await handleInteraction(signedRequest({ type: 1 }, options), { env });
    assert.equal(response.status, 401);
  }
  const response = await handleInteraction(signedRequest({ type: 1 }), { env });
  assert.deepEqual(await response.json(), { type: 1 });
});

test('only administrators can publish; an existing panel is updated with the specified colors', async () => {
  assert.equal((await invoke(command)).calls.length, 0);
  const channel = { type: 0, name: 'welcome', guild_id: id(2) };
  const existing = [{
    id: id(8), author: { id: id(1) },
    components: [{ components: [{ custom_id: '1129:ingame-name' }] }],
  }];
  const created = await invoke({ ...command, member: admin }, [channel, roleList, [], { id: id(8) }, {}]);
  assert.equal(created.result.type, 5);
  assert.equal(created.calls[3].method, 'POST');
  assert.equal(created.calls[3].body.enforce_nonce, true);
  const updated = await invoke({ ...command, member: admin }, [channel, roleList, existing, { id: id(8) }, {}]);
  assert.equal(updated.calls[3].method, 'PATCH');
  assert.equal(updated.calls[3].body.content, 'Welcome to 1129');
  assert.deepEqual(updated.calls[3].body.components[0].components.map(({ label, style }) => [label, style]),
    [['Ingame Name', 1], ['Alliance', 1], ['Guest', 2]]);
});

test('nickname form and role buttons act on the interacting member', async () => {
  const form = await invoke({ type: 3, data: { custom_id: '1129:ingame-name' } });
  assert.equal(form.result.data.components[0].component.custom_id, 'ingame-name');
  const nickname = await invoke({ type: 5, data: {
    custom_id: '1129:ingame-name-form',
    components: [{ type: 18, component: { type: 4, custom_id: 'ingame-name', value: ' Hero ' } }],
  } }, [{}, {}]);
  assert.deepEqual(nickname.calls[0].body, { nick: 'Hero' });
  assert.ok(nickname.calls[0].path.endsWith(`/members/${id(7)}`));

  const guest = await invoke({ type: 3, data: { custom_id: '1129:guest' } }, [null, {}]);
  assert.equal(guest.calls[0].method, 'PUT');
  assert.ok(guest.calls[0].path.endsWith(`/members/${id(7)}/roles/${id(4)}`));
});

test('alliance selection is restricted to configured roles and preserves other roles', async () => {
  const menu = await invoke({ type: 3, data: { custom_id: '1129:alliance' } }, [roleList, {}]);
  assert.deepEqual(menu.calls[1].body.components[0].components[0].options,
    [{ label: 'AAA', value: id(5) }, { label: 'BBB', value: id(6) }]);
  const select = (value) => ({ type: 3, data: { custom_id: '1129:alliance-select', values: [value] } });
  assert.equal((await invoke(select(id(9)))).calls.length, 0);
  assert.equal((await invoke({ ...select(id(6)), channel_id: id(9) })).calls.length, 0);
  const picked = await invoke(select(id(6)), [{ roles: [id(4), id(5), id(9)] }, {}, {}]);
  assert.deepEqual(picked.calls[1].body, { roles: [id(4), id(9), id(6)] });
});
