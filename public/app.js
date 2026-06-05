const translations = {
  en: {
    welcomeTitle: 'Welcome to StarApp', welcomeCopy: 'Private bilingual messaging with browser-side encryption.', displayName: 'Display name', phoneNumber: 'Phone number', sendOtp: 'Send OTP', startMessaging: 'Start messaging', otpHint: 'Development OTP is 123456.', encryptedReady: 'E2EE ready', chats: 'Chats', status: 'Status', calls: 'Calls', communities: 'Communities', settings: 'Settings', searchPlaceholder: 'Search or start a new chat', newChat: 'New chat', archived: 'Archived', addStatus: 'Add status', voiceCall: 'Voice call', videoCall: 'Video call', noCalls: 'No calls yet', communitiesTitle: 'Bring related groups together', communitiesCopy: 'Create spaces for teams, family, customers, and announcements.', createCommunity: 'Create community', readReceipts: 'Read receipts', disappearing: 'Disappearing messages', notifications: 'Notifications', e2ee: 'End-to-end encryption', tapForInfo: 'tap for contact info', encryptionBanner: 'Messages are encrypted in your browser before being sent.', messagePlaceholder: 'Message', privacyTitle: 'Private by design', privacyCopy: 'StarApp stores only encrypted message payloads for this prototype.', features: 'Features', featureGroups: 'Groups and communities', featureMedia: 'Media, files, and voice notes', featureCalls: 'Voice and video call flows', featureBilingual: 'Arabic and English interface', typing: 'typing...', encryptedMessage: 'Encrypted message', you: 'You'
  },
  ar: {
    welcomeTitle: 'مرحبًا بك في StarApp', welcomeCopy: 'مراسلة خاصة باللغتين مع تشفير داخل المتصفح.', displayName: 'اسم العرض', phoneNumber: 'رقم الهاتف', sendOtp: 'إرسال الرمز', startMessaging: 'ابدأ المراسلة', otpHint: 'رمز التطوير هو 123456.', encryptedReady: 'التشفير جاهز', chats: 'الدردشات', status: 'الحالات', calls: 'المكالمات', communities: 'المجتمعات', settings: 'الإعدادات', searchPlaceholder: 'ابحث أو ابدأ دردشة جديدة', newChat: 'دردشة جديدة', archived: 'الأرشيف', addStatus: 'إضافة حالة', voiceCall: 'مكالمة صوتية', videoCall: 'مكالمة فيديو', noCalls: 'لا توجد مكالمات بعد', communitiesTitle: 'اجمع المجموعات المرتبطة', communitiesCopy: 'أنشئ مساحات للفرق والعائلة والعملاء والإعلانات.', createCommunity: 'إنشاء مجتمع', readReceipts: 'مؤشرات القراءة', disappearing: 'رسائل ذاتية الاختفاء', notifications: 'الإشعارات', e2ee: 'تشفير من الطرف إلى الطرف', tapForInfo: 'اضغط لمعلومات جهة الاتصال', encryptionBanner: 'يتم تشفير الرسائل في المتصفح قبل إرسالها.', messagePlaceholder: 'رسالة', privacyTitle: 'خصوصية من البداية', privacyCopy: 'يحفظ StarApp نصوصًا مشفرة فقط في هذا النموذج.', features: 'المميزات', featureGroups: 'المجموعات والمجتمعات', featureMedia: 'الوسائط والملفات والرسائل الصوتية', featureCalls: 'مسارات المكالمات الصوتية والمرئية', featureBilingual: 'واجهة عربية وإنجليزية', typing: 'يكتب الآن...', encryptedMessage: 'رسالة مشفرة', you: 'أنت'
  }
};

const state = {
  lang: localStorage.getItem('starapp_lang') || 'en',
  token: localStorage.getItem('starapp_token'),
  me: null,
  contacts: [],
  conversations: [],
  messages: [],
  statuses: [],
  calls: [],
  currentConversationId: null,
  cryptoKey: null
};

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function t(key) { return translations[state.lang][key] || translations.en[key] || key; }

function applyLanguage() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  localStorage.setItem('starapp_lang', state.lang);
}

async function deriveKey(phone) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(`starapp:${phone}`), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: new TextEncoder().encode('starapp-demo-salt'), iterations: 120000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function encode(buffer) { return btoa(String.fromCharCode(...new Uint8Array(buffer))); }
function decode(text) { return Uint8Array.from(atob(text), char => char.charCodeAt(0)); }

async function encryptText(plainText) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, state.cryptoKey, new TextEncoder().encode(plainText));
  return { cipherText: encode(cipher), nonce: encode(iv) };
}

async function decryptText(message) {
  if (message.type === 'system') return message.cipherText;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(message.nonce) }, state.cryptoKey, decode(message.cipherText));
    return new TextDecoder().decode(plain);
  } catch {
    return `🔒 ${t('encryptedMessage')}`;
  }
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const response = await fetch(path, { ...options, headers });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function requestOtp() {
  const phone = $('#phone').value.trim();
  await api('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone }) });
  $('#otp').value = '123456';
}

async function login() {
  const phone = $('#phone').value.trim();
  state.cryptoKey = await deriveKey(phone);
  const data = await api('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone, otp: $('#otp').value.trim(), name: $('#name').value.trim() }) });
  state.token = data.token;
  state.me = data.user;
  localStorage.setItem('starapp_token', state.token);
  localStorage.setItem('starapp_phone', phone);
  await bootstrap();
}

async function bootstrap() {
  if (!state.cryptoKey) state.cryptoKey = await deriveKey(localStorage.getItem('starapp_phone') || '+201000000000');
  const data = await api('/api/bootstrap');
  Object.assign(state, data);
  state.currentConversationId = state.conversations[0]?.id;
  $('#auth').classList.add('is-hidden');
  $('#app').classList.remove('is-hidden');
  $('#meAvatar').textContent = state.me.avatar;
  $('#meName').textContent = state.me.name;
  renderAll();
}

function renderAll() { renderChats(); renderStatuses(); renderCalls(); renderMessages(); }

function renderChats() {
  const query = $('#search').value.toLowerCase();
  $('#chatList').innerHTML = '';
  state.conversations
    .filter(chat => chat.title.toLowerCase().includes(query))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastActivity - a.lastActivity)
    .forEach(chat => {
      const item = document.createElement('button');
      item.className = `chat-item ${chat.id === state.currentConversationId ? 'active' : ''}`;
      item.innerHTML = `<div class="avatar">${chat.avatar}</div><div><h4>${chat.title}</h4><p>${chat.type === 'group' ? '👥 ' : ''}${chat.pinned ? '📌 ' : ''}${t('encryptedMessage')}</p></div>${chat.unread ? `<span class="badge">${chat.unread}</span>` : '<span></span>'}`;
      item.addEventListener('click', () => selectConversation(chat.id));
      $('#chatList').appendChild(item);
    });
}

function renderStatuses() {
  $('#statusList').innerHTML = '';
  state.statuses.forEach(status => {
    const item = document.createElement('div');
    item.className = 'status-item';
    item.innerHTML = `<div class="avatar" style="background:${status.color}">${status.avatar}</div><div><h4>${status.name}</h4><p>${new Date(status.createdAt).toLocaleTimeString()}</p></div><span>›</span>`;
    $('#statusList').appendChild(item);
  });
}

function renderCalls() {
  const list = $('#callList');
  list.className = state.calls.length ? 'list' : 'list empty';
  list.innerHTML = state.calls.length ? '' : t('noCalls');
  state.calls.forEach(call => {
    const chat = state.conversations.find(item => item.id === call.conversationId);
    const item = document.createElement('div');
    item.className = 'call-item';
    item.innerHTML = `<div class="avatar">${chat?.avatar || '★'}</div><div><h4>${chat?.title || 'StarApp'}</h4><p>${call.mode} · ${call.status}</p></div><span>${call.mode === 'video' ? '▣' : '☎'}</span>`;
    list.appendChild(item);
  });
}

async function renderMessages() {
  const chat = state.conversations.find(item => item.id === state.currentConversationId);
  if (!chat) return;
  $('#chatTitle').textContent = chat.title;
  $('#chatAvatar').textContent = chat.avatar;
  $('#messages').innerHTML = '';
  for (const message of state.messages.filter(item => item.conversationId === chat.id)) {
    const bubble = document.createElement('div');
    bubble.className = `message ${message.senderId === state.me.id ? 'me' : ''} ${message.type === 'system' ? 'system' : ''}`;
    const body = await decryptText(message);
    bubble.innerHTML = `<div>${body}</div><small>${message.senderId === state.me.id ? t('you') : ''} ${new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ✓✓</small>`;
    $('#messages').appendChild(bubble);
  }
  $('#messages').scrollTop = $('#messages').scrollHeight;
}

function selectConversation(id) {
  state.currentConversationId = id;
  renderChats();
  renderMessages();
}

async function sendMessage(type = 'text', attachment = null) {
  const input = $('#messageInput');
  const text = attachment ? `📎 ${attachment.name}` : input.value.trim();
  if (!text) return;
  const encrypted = await encryptText(text);
  await api('/api/messages', { method: 'POST', body: JSON.stringify({ conversationId: state.currentConversationId, type, attachment, ...encrypted }) });
  input.value = '';
  renderMessages();
}

async function startCall(mode) {
  const call = await api('/api/calls', { method: 'POST', body: JSON.stringify({ conversationId: state.currentConversationId, mode }) });
  state.calls.unshift(call);
  renderCalls();
}

async function addStatus() {
  const caption = prompt(state.lang === 'ar' ? 'اكتب الحالة' : 'Write a status') || '';
  const status = await api('/api/statuses', { method: 'POST', body: JSON.stringify({ caption, color: `hsl(${Math.floor(Math.random() * 360)} 80% 45%)` }) });
  state.statuses.unshift(status);
  renderStatuses();
}

$$('.tabs button').forEach(tab => tab.addEventListener('click', () => {
  $$('.tabs button').forEach(button => button.classList.remove('active'));
  $$('.panel').forEach(panel => panel.classList.remove('active'));
  tab.classList.add('active');
  $(`#panel-${tab.dataset.tab}`).classList.add('active');
}));

$('#languageToggle').addEventListener('click', () => { state.lang = state.lang === 'en' ? 'ar' : 'en'; applyLanguage(); renderAll(); });
$('#requestOtp').addEventListener('click', requestOtp);
$('#login').addEventListener('click', login);
$('#sendMessage').addEventListener('click', () => sendMessage());
$('#messageInput').addEventListener('keydown', event => { if (event.key === 'Enter') sendMessage(); });
$('#messageInput').addEventListener('input', () => { $('#typing').textContent = t('typing'); setTimeout(() => { $('#typing').textContent = ''; }, 900); });
$('#fileInput').addEventListener('change', event => event.target.files[0] && sendMessage('file', { name: event.target.files[0].name, size: event.target.files[0].size }));
$('#voiceCall').addEventListener('click', () => startCall('voice'));
$('#videoCall').addEventListener('click', () => startCall('video'));
$('#headerVoice').addEventListener('click', () => startCall('voice'));
$('#headerVideo').addEventListener('click', () => startCall('video'));
$('#addStatus').addEventListener('click', addStatus);
$('#search').addEventListener('input', renderChats);
$('#recordVoice').addEventListener('click', () => sendMessage('voice'));

function connectEvents() {
  const events = new EventSource('/api/events');
  events.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (!state.messages.some(item => item.id === message.id)) state.messages.push(message);
    renderMessages();
  });
  events.addEventListener('status', event => {
    const status = JSON.parse(event.data);
    if (!state.statuses.some(item => item.id === status.id)) state.statuses.unshift(status);
    renderStatuses();
  });
  events.addEventListener('call', event => {
    const call = JSON.parse(event.data);
    if (!state.calls.some(item => item.id === call.id)) state.calls.unshift(call);
    renderCalls();
  });
}

applyLanguage();
connectEvents();
if (state.token) bootstrap().catch(() => localStorage.clear());
