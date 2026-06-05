import http from 'http';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 3000;
const DEV_OTP = process.env.STARAPP_DEV_OTP || '123456';

const users = new Map();
const sessions = new Map();
const otpRequests = new Map();
const conversations = new Map();
const statuses = new Map();
const calls = [];
const eventClients = new Set();

const starterContacts = [
  { id: 'u_mona', name: 'Mona Ali', phone: '+201001112223', avatar: 'MA', about: 'Available', publicKey: null },
  { id: 'u_omar', name: 'Omar Hassan', phone: '+201005556667', avatar: 'OH', about: 'Building something great', publicKey: null },
  { id: 'u_support', name: 'Star Support', phone: '+10000000000', avatar: 'SS', about: 'Here to help', publicKey: null }
];

const seedMessages = [
  { id: 'm_1', conversationId: 'c_support', senderId: 'u_support', type: 'system', cipherText: 'Welcome to StarApp. Messages are encrypted in the browser before they leave your device.', nonce: '', createdAt: Date.now() - 1000 * 60 * 60 },
  { id: 'm_2', conversationId: 'c_team', senderId: 'u_mona', type: 'system', cipherText: 'Team space is ready for bilingual chat, files, voice notes, and calls.', nonce: '', createdAt: Date.now() - 1000 * 60 * 30 }
];

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml']
]);

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 2_000_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    avatar: user.avatar,
    about: user.about,
    publicKey: user.publicKey || null
  };
}

function ensureUser({ phone, name = 'Star User', publicKey = null }) {
  const safePhone = String(phone || '').trim();
  if (!safePhone) throw new Error('Phone is required');

  if (!users.has(safePhone)) {
    users.set(safePhone, {
      id: `u_${crypto.randomUUID()}`,
      phone: safePhone,
      name,
      avatar: name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'SU',
      about: 'Hey there! I am using StarApp.',
      publicKey
    });
  }

  const user = users.get(safePhone);
  if (name && name !== 'Star User') {
    user.name = name;
    user.avatar = name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase() || user.avatar;
  }
  if (publicKey) user.publicKey = publicKey;
  return user;
}

function seedUserSpace(user) {
  const supportConversation = {
    id: 'c_support',
    type: 'direct',
    title: 'Star Support',
    avatar: 'SS',
    memberIds: [user.id, 'u_support'],
    unread: 1,
    pinned: true,
    archived: false,
    muted: false,
    lastActivity: Date.now() - 1000 * 60 * 5
  };

  const teamConversation = {
    id: 'c_team',
    type: 'group',
    title: 'StarApp Team',
    avatar: 'ST',
    memberIds: [user.id, 'u_mona', 'u_omar'],
    unread: 0,
    pinned: false,
    archived: false,
    muted: false,
    lastActivity: Date.now() - 1000 * 60 * 30
  };

  if (!conversations.has(user.id)) conversations.set(user.id, [supportConversation, teamConversation]);
  if (!statuses.has(user.id)) {
    statuses.set(user.id, [
      { id: 's_1', userId: 'u_mona', name: 'Mona Ali', avatar: 'MA', color: '#22c55e', createdAt: Date.now() - 1000 * 60 * 18 },
      { id: 's_2', userId: 'u_omar', name: 'Omar Hassan', avatar: 'OH', color: '#38bdf8', createdAt: Date.now() - 1000 * 60 * 55 }
    ]);
  }
}

function getSession(req) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  return token ? sessions.get(token) : null;
}

function publish(event, payload) {
  const packet = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of eventClients) res.write(packet);
}

async function serveStatic(req, res) {
  const safeUrl = new URL(req.url, 'http://localhost');
  const requestedPath = safeUrl.pathname === '/' ? '/index.html' : safeUrl.pathname;
  const filePath = path.normalize(path.join(__dirname, 'public', requestedPath));
  if (!filePath.startsWith(path.join(__dirname, 'public'))) return sendJson(res, 403, { error: 'Forbidden' });
  try {
    const file = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': mimeTypes.get(path.extname(filePath)) || 'application/octet-stream' });
    res.end(file);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

async function handleApi(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const session = getSession(req);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, name: 'StarApp', encryptedTransport: true });
  }

  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    res.write(': connected\n\n');
    eventClients.add(res);
    req.on('close', () => eventClients.delete(res));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/request-otp') {
    const body = await readJson(req);
    const phone = String(body.phone || '').trim();
    if (!phone) return sendJson(res, 400, { error: 'Phone is required' });
    otpRequests.set(phone, { code: DEV_OTP, expiresAt: Date.now() + 1000 * 60 * 10 });
    return sendJson(res, 200, { ok: true, message: 'OTP generated for development', devOtp: DEV_OTP });
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/verify-otp') {
    const body = await readJson(req);
    const request = otpRequests.get(String(body.phone || '').trim());
    if (!request || request.expiresAt < Date.now() || request.code !== String(body.otp || '')) {
      return sendJson(res, 400, { error: 'Invalid OTP' });
    }
    const user = ensureUser({ phone: body.phone, name: body.name, publicKey: body.publicKey });
    seedUserSpace(user);
    const token = crypto.randomUUID();
    sessions.set(token, { user, createdAt: Date.now() });
    return sendJson(res, 200, { token, user: publicUser(user) });
  }

  if (!session) return sendJson(res, 401, { error: 'Unauthorized' });

  if (req.method === 'GET' && url.pathname === '/api/bootstrap') {
    seedUserSpace(session.user);
    return sendJson(res, 200, {
      me: publicUser(session.user),
      contacts: starterContacts,
      conversations: conversations.get(session.user.id) || [],
      messages: seedMessages,
      statuses: statuses.get(session.user.id) || [],
      calls,
      privacy: {
        e2ee: true,
        disappearingMessages: ['24h', '7d', '90d'],
        readReceipts: true,
        blockedContacts: []
      }
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/messages') {
    const body = await readJson(req);
    const message = {
      id: `m_${crypto.randomUUID()}`,
      conversationId: body.conversationId,
      senderId: session.user.id,
      type: body.type || 'text',
      cipherText: body.cipherText,
      nonce: body.nonce,
      attachment: body.attachment || null,
      createdAt: Date.now(),
      status: 'sent'
    };
    seedMessages.push(message);
    publish('message', message);
    return sendJson(res, 201, message);
  }

  if (req.method === 'POST' && url.pathname === '/api/statuses') {
    const body = await readJson(req);
    const status = {
      id: `s_${crypto.randomUUID()}`,
      userId: session.user.id,
      name: session.user.name,
      avatar: session.user.avatar,
      color: body.color || '#7c3aed',
      caption: body.caption || '',
      createdAt: Date.now()
    };
    const userStatuses = statuses.get(session.user.id) || [];
    userStatuses.unshift(status);
    statuses.set(session.user.id, userStatuses);
    publish('status', status);
    return sendJson(res, 201, status);
  }

  if (req.method === 'POST' && url.pathname === '/api/calls') {
    const body = await readJson(req);
    const call = {
      id: `call_${crypto.randomUUID()}`,
      conversationId: body.conversationId,
      callerId: session.user.id,
      mode: body.mode || 'voice',
      status: 'ringing',
      createdAt: Date.now()
    };
    calls.unshift(call);
    publish('call', call);
    return sendJson(res, 201, call);
  }

  return sendJson(res, 404, { error: 'Not found' });
}

export const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/api/')) return await handleApi(req, res);
    return await serveStatic(req, res);
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Server error' });
  }
});

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, () => {
    console.log(`StarApp is running on http://localhost:${PORT}`);
  });
}
