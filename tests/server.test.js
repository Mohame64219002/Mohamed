import test from 'node:test';
import assert from 'node:assert/strict';
import { server } from '../server.js';

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const listener = server.listen(0, async () => {
      try {
        const { port } = listener.address();
        const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
        const body = await response.json();
        listener.close(() => resolve({ response, body }));
      } catch (error) {
        listener.close(() => reject(error));
      }
    });
  });
}

test('health endpoint advertises encrypted transport', async () => {
  const { response, body } = await request('/api/health');
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.name, 'StarApp');
  assert.equal(body.encryptedTransport, true);
});

test('OTP login returns a session and bootstrap data', async () => {
  const phone = '+201234567890';
  const otp = await request('/api/auth/request-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone })
  });
  assert.equal(otp.response.status, 200);
  assert.equal(otp.body.devOtp, '123456');

  const login = await request('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, otp: '123456', name: 'Test User' })
  });
  assert.equal(login.response.status, 200);
  assert.ok(login.body.token);
  assert.equal(login.body.user.name, 'Test User');

  const bootstrap = await request('/api/bootstrap', {
    headers: { Authorization: `Bearer ${login.body.token}` }
  });
  assert.equal(bootstrap.response.status, 200);
  assert.equal(bootstrap.body.privacy.e2ee, true);
  assert.ok(bootstrap.body.conversations.length >= 2);
});

test('message API stores encrypted payloads without requiring plain text', async () => {
  const phone = '+209998887776';
  await request('/api/auth/request-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone })
  });
  const login = await request('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, otp: '123456', name: 'Encrypted User' })
  });

  const message = await request('/api/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.body.token}` },
    body: JSON.stringify({ conversationId: 'c_support', cipherText: 'abc123', nonce: 'nonce123' })
  });

  assert.equal(message.response.status, 201);
  assert.equal(message.body.cipherText, 'abc123');
  assert.equal(message.body.nonce, 'nonce123');
  assert.equal(message.body.type, 'text');
  assert.equal(Object.hasOwn(message.body, 'plainText'), false);
});
