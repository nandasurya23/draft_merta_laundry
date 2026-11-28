import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hashPin, verifyPin, signSession, verifySession } from '../../lib/auth';

describe('Core: Authentication & Session Security', () => {
  it('hashPin hashes a 4-digit PIN and verifyPin validates matching PIN', async () => {
    const pin = '1234';
    const hash = await hashPin(pin);

    assert.notEqual(hash, pin);
    assert.ok(hash.startsWith('$2'));
    assert.equal(await verifyPin(pin, hash), true);
  });

  it('verifyPin rejects an incorrect PIN', async () => {
    const hash = await hashPin('1234');
    assert.equal(await verifyPin('9999', hash), false);
    assert.equal(await verifyPin('', hash), false);
  });

  it('hashPin produces unique salts for identical PINs', async () => {
    const hashA = await hashPin('4321');
    const hashB = await hashPin('4321');
    assert.notEqual(hashA, hashB);
  });

  it('signSession and verifySession perform round-trip for OWNER role', async () => {
    const token = await signSession({
      userId: 'user-owner-1',
      userName: 'Pak Merta',
      role: 'OWNER',
    });

    const payload = await verifySession(token);
    assert.ok(payload);
    assert.equal(payload.userId, 'user-owner-1');
    assert.equal(payload.userName, 'Pak Merta');
    assert.equal(payload.role, 'OWNER');
  });

  it('signSession and verifySession perform round-trip for KARYAWAN role', async () => {
    const token = await signSession({
      userId: 'user-staff-1',
      userName: 'Pegawai A',
      role: 'KARYAWAN',
    });

    const payload = await verifySession(token);
    assert.ok(payload);
    assert.equal(payload.userId, 'user-staff-1');
    assert.equal(payload.userName, 'Pegawai A');
    assert.equal(payload.role, 'KARYAWAN');
  });

  it('verifySession returns null for tampered, malformed, or empty tokens', async () => {
    const token = await signSession({
      userId: 'user-1',
      userName: 'Kasir',
      role: 'KARYAWAN',
    });
    const tampered = `${token.slice(0, -4)}XXXX`;

    assert.equal(await verifySession(tampered), null);
    assert.equal(await verifySession('not-a-jwt'), null);
    assert.equal(await verifySession(''), null);
  });
});
