import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { FastifyInstance } from 'fastify';

describe('Public Profile & Lookup Integration (Addition A)', () => {
  let db: MemoryDatabase;
  let app: FastifyInstance;

  const validPassword = 'CorrectHorseBatteryStaple99!';

  beforeEach(async () => {
    db = new MemoryDatabase();
    app = buildApp({ db, enableRateLimit: false, startCleanupJob: false });
    await app.ready();
  });

  async function registerUser(displayName: string, numberInput?: string): Promise<{ number: string; accessToken: string }> {
    let number: string;
    let reservationToken: string;

    if (numberInput) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/numbers/reserve',
        payload: { number: numberInput },
      });
      const body = JSON.parse(res.payload);
      number = body.number;
      reservationToken = body.reservationToken;
    } else {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/numbers/suggest?count=1',
      });
      const body = JSON.parse(res.payload);
      number = body.numbers[0];
      reservationToken = body.items[0].reservationToken;
    }

    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number,
        password: validPassword,
        reservationToken,
        displayName,
        about: 'Hey there! Using Voxora.',
        avatar: { kind: 'initial', value: 'teal' },
      },
    });

    const regBody = JSON.parse(regRes.payload);
    return {
      number,
      accessToken: regBody.accessToken,
    };
  }

  it('register with name and about: another account lookup returns profile', async () => {
    const userA = await registerUser('Alice Walker');
    const userB = await registerUser('Bob Singer');

    const lookupRes = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(userA.number)}`,
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });

    expect(lookupRes.statusCode).toBe(200);
    const body = JSON.parse(lookupRes.payload);
    expect(body.exists).toBe(true);
    expect(body.profile).toBeDefined();
    expect(body.profile.displayName).toBe('Alice Walker');
    expect(body.profile.about).toBe('Hey there! Using Voxora.');
    expect(body.profile.avatar).toEqual({ kind: 'initial', value: 'teal' });
  });

  it('update profile: PUT /v1/profile updates name, about, avatar and sets updatedAt', async () => {
    const userA = await registerUser('Alice OldName');

    const updateRes = await app.inject({
      method: 'PUT',
      url: '/v1/profile',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
      payload: {
        displayName: 'Alice NewName',
        about: 'Updated status',
        avatar: { kind: 'preset', value: 'preset_3' },
      },
    });

    expect(updateRes.statusCode).toBe(200);
    const updateBody = JSON.parse(updateRes.payload);
    expect(updateBody.displayName).toBe('Alice NewName');
    expect(updateBody.about).toBe('Updated status');
    expect(updateBody.avatar).toEqual({ kind: 'preset', value: 'preset_3' });
    expect(updateBody.updatedAt).toBeDefined();

    // GET /v1/profile/me restores the updated profile
    const meRes = await app.inject({
      method: 'GET',
      url: '/v1/profile/me',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    const meBody = JSON.parse(meRes.payload);
    expect(meBody.displayName).toBe('Alice NewName');
    expect(meBody.avatar.value).toBe('preset_3');
  });

  it('hidden by profile_visibility = nobody: lookup returns exists: true without profile', async () => {
    const userA = await registerUser('Private Alice');
    const userB = await registerUser('Curious Bob');

    // Alice sets profile_visibility to nobody
    const privRes = await app.inject({
      method: 'PUT',
      url: '/v1/privacy',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
      payload: { profile_visibility: 'nobody' },
    });
    expect(privRes.statusCode).toBe(200);

    // Bob looks up Alice
    const lookupRes = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(userA.number)}`,
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });

    expect(lookupRes.statusCode).toBe(200);
    const body = JSON.parse(lookupRes.payload);
    expect(body.exists).toBe(true);
    expect(body.profile).toBeUndefined(); // NO profile returned!
  });

  it('hidden by discoverability: lookup returns exists: false', async () => {
    const userA = await registerUser('Ghost Alice');
    const userB = await registerUser('Curious Bob');

    // Alice disables discoverability
    await app.inject({
      method: 'PUT',
      url: '/v1/privacy',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
      payload: { discoverable: false },
    });

    // Bob looks up Alice
    const lookupRes = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(userA.number)}`,
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });

    expect(lookupRes.statusCode).toBe(200);
    const body = JSON.parse(lookupRes.payload);
    expect(body.exists).toBe(false);
    expect(body.profile).toBeUndefined();
  });

  it('hidden by block either way: no profile returned if caller blocked target OR target blocked caller', async () => {
    const userA = await registerUser('Alice InBlock');
    const userB = await registerUser('Bob InBlock');

    // 1. Bob blocks Alice
    const blockRes = await app.inject({
      method: 'PUT',
      url: `/v1/blocks/${encodeURIComponent(userA.number)}`,
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });
    expect(blockRes.statusCode).toBe(200);

    // Bob looking up Alice -> No profile returned
    const bobLookup = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(userA.number)}`,
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });
    expect(bobLookup.statusCode).toBe(200);
    expect(JSON.parse(bobLookup.payload).exists).toBe(true);
    expect(JSON.parse(bobLookup.payload).profile).toBeUndefined();

    // Alice looking up Bob -> No profile returned
    const aliceLookup = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(userB.number)}`,
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(aliceLookup.statusCode).toBe(200);
    expect(JSON.parse(aliceLookup.payload).exists).toBe(true);
    expect(JSON.parse(aliceLookup.payload).profile).toBeUndefined();
  });

  it('response shape identical for hidden vs not allowed: { exists: true }', async () => {
    const userA = await registerUser('Alice Shapes');
    const userB = await registerUser('Bob Shapes');

    // Make Alice private
    await app.inject({
      method: 'PUT',
      url: '/v1/privacy',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
      payload: { profile_visibility: 'nobody' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(userA.number)}`,
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });

    expect(res.statusCode).toBe(200);
    const keys = Object.keys(JSON.parse(res.payload));
    expect(keys).toEqual(['exists']);
  });

  it('profile restored on login', async () => {
    const userA = await registerUser('Alice Restored');

    const loginRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        number: userA.number,
        password: validPassword,
      },
    });

    expect(loginRes.statusCode).toBe(200);
    const loginBody = JSON.parse(loginRes.payload);
    expect(loginBody.profile).toBeDefined();
    expect(loginBody.profile.displayName).toBe('Alice Restored');
    expect(loginBody.profile.avatar.value).toBe('teal');
  });

  it('no profile after account deletion', async () => {
    const userA = await registerUser('Alice Vanishing');
    const userB = await registerUser('Bob Observing');

    // Alice deletes account
    await app.inject({
      method: 'DELETE',
      url: '/v1/accounts/me',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });

    // Bob looks up Alice
    const lookupRes = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(userA.number)}`,
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });

    expect(lookupRes.statusCode).toBe(200);
    const body = JSON.parse(lookupRes.payload);
    expect(body.exists).toBe(false);
    expect(body.profile).toBeUndefined();
  });
});
