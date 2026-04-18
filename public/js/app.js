// ─── LinkUp PWA App ────────────────────────────────────────────
const App = (() => {
  const API = '/api';
  let token = localStorage.getItem('lu_token');
  let user  = JSON.parse(localStorage.getItem('lu_user') || 'null');
  let socket = null;
  let currentChatId = null;
  let applyTargetId = null;

  // Feed state
  let allRequests = [];
  let activeCat   = 'All';

  // ──── Init ────────────────────────────────────────────────────
  function init() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    // Auth tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
        clearError();
      });
    });

    // Enter key on auth inputs
    ['login-email','login-password'].forEach(id => {
      document.getElementById(id)?.addEventListener('keydown', e => {
        if (e.key === 'Enter') login();
      });
    });
    ['reg-username','reg-email','reg-password'].forEach(id => {
      document.getElementById(id)?.addEventListener('keydown', e => {
        if (e.key === 'Enter') register();
      });
    });

    // Splash then check auth
    setTimeout(() => {
      if (token && user) {
        showApp();
      } else {
        showScreen('auth');
      }
    }, 1200);
  }

  // ──── Auth ────────────────────────────────────────────────────
  async function login() {
    const email    = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    clearError();
    if (!email || !password) return showError('Please fill all fields');
    const btn = document.querySelector('#tab-login .btn-primary');
    btn.textContent = 'Signing in…'; btn.disabled = true;
    try {
      const data = await req('POST', '/auth/login', { email, password }, false);
      saveSession(data);
      showApp();
    } catch (e) {
      showError(e.message);
      btn.textContent = 'Sign In'; btn.disabled = false;
    }
  }

  async function register() {
    const username = document.getElementById('reg-username').value.trim();
    const email    = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    clearError();
    if (!username || !email || !password) return showError('Please fill all fields');
    if (username.length < 3) return showError('Username must be at least 3 characters');
    if (password.length < 6) return showError('Password must be at least 6 characters');
    const btn = document.querySelector('#tab-register .btn-primary');
    btn.textContent = 'Creating…'; btn.disabled = true;
    try {
      const data = await req('POST', '/auth/register', { username, email, password }, false);
      saveSession(data);
      showApp();
    } catch (e) {
      showError(e.message);
      btn.textContent = 'Create Account'; btn.disabled = false;
    }
  }

  function saveSession(data) {
    token = data.token;
    user  = data.user;
    localStorage.setItem('lu_token', token);
    localStorage.setItem('lu_user', JSON.stringify(user));
  }

  function logout() {
    if (!confirm('Sign out of LinkUp?')) return;
    localStorage.removeItem('lu_token');
    localStorage.removeItem('lu_user');
    if (socket) socket.disconnect();
    token = null; user = null;
    showScreen('auth');
  }

  // ──── App Shell ───────────────────────────────────────────────
  function showApp() {
    const initial = user.username[0].toUpperCase();
    document.getElementById('topbar-initial').textContent = initial;
    // Profile page
    document.getElementById('profile-avatar-lg').textContent = initial;
    document.getElementById('profile-name').textContent = '@' + user.username;
    document.getElementById('profile-email').textContent = user.email;

    initSocket();
    showScreen('app');
    loadFeed();
    loadProfileStats();
  }

  function showScreen(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('screen-' + name).classList.add('active');
  }

  function showPage(name, btn) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('page-' + name).classList.add('active');
    if (btn) btn.classList.add('active');

    if (name === 'feed')    loadFeed();
    if (name === 'mine')    loadMine();
    if (name === 'chats')   loadChats();
    if (name === 'profile') loadProfileStats();
  }

  // ──── Profile Stats ───────────────────────────────────────────
  async function loadProfileStats() {
    try {
      const [requests, chats] = await Promise.all([
        req('GET', '/requests/mine'),
        req('GET', '/chats')
      ]);
      document.getElementById('stat-requests').textContent = requests.length;
      document.getElementById('stat-chats').textContent    = chats.length;
      document.getElementById('stat-matched').textContent  = requests.filter(r => r.status === 'matched').length;
    } catch {}
  }

  function toggleNotifications() {
    const btn = document.getElementById('notif-toggle');
    if (Notification.permission === 'granted') {
      toast('Notifications already enabled');
      btn.textContent = 'Enabled'; btn.classList.add('on');
    } else {
      Notification.requestPermission().then(p => {
        if (p === 'granted') {
          btn.textContent = 'Enabled'; btn.classList.add('on');
          toast('✓ Notifications enabled');
        } else {
          toast('Notifications blocked');
        }
      });
    }
  }

  // ──── Socket.IO ───────────────────────────────────────────────
  function initSocket() {
    socket = io({ auth: { token }, reconnectionAttempts: 5 });

    socket.on('connect_error', () => {});

    socket.on('new_message', (msg) => {
      if (currentChatId) {
        renderMessage(msg);
      } else {
        // Badge increment
        const badge = document.getElementById('chat-badge');
        const cur   = parseInt(badge.textContent) || 0;
        badge.textContent = cur + 1;
        badge.classList.remove('hidden');

        // Push notification
        if (Notification.permission === 'granted') {
          new Notification('New message on LinkUp', {
            body: msg.text.substring(0, 80),
            icon: '/icons/icon-192.svg'
          });
        }
      }
    });
  }

  // ──── Feed ────────────────────────────────────────────────────
  async function loadFeed() {
    const list = document.getElementById('feed-list');
    list.innerHTML = '<div class="loading-state"><div class="spinner"></div></div>';
    try {
      allRequests = await req('GET', '/requests');
      renderFeed();
    } catch {
      list.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠</div><p>Could not load feed</p></div>`;
    }
  }

  function renderFeed() {
    const list    = document.getElementById('feed-list');
    const query   = document.getElementById('feed-search')?.value.toLowerCase() || '';
    const filtered = allRequests.filter(r => {
      const matchCat = activeCat === 'All' || r.category === activeCat;
      const matchQ   = !query ||
        r.title.toLowerCase().includes(query) ||
        r.description.toLowerCase().includes(query);
      return matchCat && matchQ;
    });

    if (!filtered.length) {
      list.innerHTML = `<div class="empty-state"><div class="empty-icon">◎</div><p>${query ? 'No results for "' + esc(query) + '"' : 'No open requests in this category'}<br><small>Be the first to post!</small></p></div>`;
      return;
    }
    list.innerHTML = filtered.map(r => feedCard(r)).join('');
  }

  function filterFeed() { renderFeed(); }

  function setCat(btn) {
    document.querySelectorAll('.cat-pill').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    activeCat = btn.dataset.cat;
    renderFeed();
  }

  function feedCard(r) {
    const isOwn    = r.requester._id === user.id;
    const initial  = r.requester.username[0].toUpperCase();
    const appCount = r.applications?.filter(a => a.status === 'pending').length || 0;
    const alreadyApplied = r.applications?.some(a => a.applicant === user.id);
    const amountDisplay = (r.amount && r.amount > 0) ? `<div class="card-amount">💰 ${r.amount.toLocaleString()} ETB</div>` : '';

    return `
      <div class="request-card">
        <div class="card-top">
          <div class="card-title">${esc(r.title)}</div>
          <span class="cat-badge">${esc(r.category)}</span>
        </div>
        <div class="card-desc">${esc(r.description)}</div>
        ${amountDisplay}
        <div class="card-meta">
          <div class="card-author">
            <div class="avatar-tiny">${initial}</div>
            <span>@${esc(r.requester.username)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="color:var(--text3)">${timeAgo(r.createdAt)}</span>
            <span class="status-pill status-${r.status}">${r.status.toUpperCase()}</span>
          </div>
        </div>
        <div class="card-actions">
          ${isOwn
            ? `<button class="btn-sm btn-view-apps" onclick="App.viewApps('${r._id}')">
                 📋 ${appCount} Application${appCount !== 1 ? 's' : ''}
               </button>`
            : r.status === 'open' && !alreadyApplied
              ? `<button class="btn-sm btn-apply" onclick="App.showApply('${r._id}','${escAttr(r.title)}','${escAttr(r.description)}',${r.amount})">
                   ✦ Apply as Info Giver
                 </button>`
              : alreadyApplied && r.status === 'open'
                ? `<button class="btn-sm btn-view-apps" disabled>✓ Applied</button>`
                : `<button class="btn-sm btn-view-apps" disabled>Closed</button>`
          }
        </div>
      </div>`;
  }

  // ──── My Requests ─────────────────────────────────────────────
  async function loadMine() {
    const list = document.getElementById('mine-list');
    list.innerHTML = '<div class="loading-state"><div class="spinner"></div></div>';
    try {
      const requests = await req('GET', '/requests/mine');
      if (!requests.length) {
        list.innerHTML = `<div class="empty-state"><div class="empty-icon">◈</div><p>No requests yet.<br>Tap ＋ to post one.</p></div>`;
        return;
      }
      list.innerHTML = requests.map(r => mineCard(r)).join('');
    } catch { list.innerHTML = `<div class="empty-state"><p>Error loading</p></div>`; }
  }

  function mineCard(r) {
    const total    = r.applications?.length || 0;
    const pending  = r.applications?.filter(a => a.status === 'pending').length || 0;
    const amountDisplay = (r.amount && r.amount > 0) ? `<div class="card-amount">💰 ${r.amount.toLocaleString()} ETB</div>` : '';
    return `
      <div class="request-card">
        <div class="card-top">
          <div class="card-title">${esc(r.title)}</div>
          <span class="cat-badge">${esc(r.category)}</span>
        </div>
        <div class="card-desc">${esc(r.description)}</div>
        ${amountDisplay}
        <div class="card-meta">
          <span style="color:var(--text3)">${timeAgo(r.createdAt)}</span>
          <span class="status-pill status-${r.status}">${r.status.toUpperCase()}</span>
        </div>
        <div class="card-actions">
          <button class="btn-sm btn-view-apps" onclick="App.viewApps('${r._id}')">
            📋 ${total} App${total !== 1 ? 's' : ''}${pending ? ` <span style="color:var(--accent2)">(${pending} new)</span>` : ''}
          </button>
          ${r.status === 'matched'
            ? `<button class="btn-sm btn-open-chat" onclick="App.openChatFromRequest('${r._id}')">💬 Open Chat</button>`
            : ''
          }
        </div>
      </div>`;
  }

  // ──── Chats ───────────────────────────────────────────────────
  async function loadChats() {
    const list = document.getElementById('chats-list');
    list.innerHTML = '<div class="loading-state"><div class="spinner"></div></div>';
    // Clear badge when chats page is opened
    document.getElementById('chat-badge').classList.add('hidden');
    try {
      const chats = await req('GET', '/chats');
      if (!chats.length) {
        list.innerHTML = `<div class="empty-state"><div class="empty-icon">💬</div><p>No active chats yet.<br>Apply to a request to get started.</p></div>`;
        return;
      }
      list.innerHTML = chats.map(c => chatItem(c)).join('');
    } catch { list.innerHTML = `<div class="empty-state"><p>Error loading chats</p></div>`; }
  }

  function chatItem(c) {
    const other  = c.requester._id === user.id ? c.giver : c.requester;
    const lastMsg = c.messages?.at(-1);
    const initial = other.username[0].toUpperCase();
    return `
      <div class="chat-item" onclick="App.openChat('${c._id}')">
        <div class="avatar-md">${initial}</div>
        <div class="chat-item-info">
          <div class="chat-item-name">@${esc(other.username)}</div>
          <div class="chat-item-topic">${esc(c.infoRequest?.title || '')}</div>
          <div class="chat-item-last">${lastMsg ? esc(lastMsg.text) : 'No messages yet'}</div>
        </div>
        <div class="chat-item-time">${lastMsg ? timeAgo(lastMsg.sentAt) : ''}</div>
      </div>`;
  }

  // ──── Open Chat ───────────────────────────────────────────────
  async function openChat(chatId) {
    currentChatId = chatId;
    const msgs = document.getElementById('messages-container');
    msgs.innerHTML = '<div class="loading-state"><div class="spinner"></div></div>';
    showScreen('chat');
    try {
      const chat = await req('GET', '/chats/' + chatId);
      const other = chat.requester._id === user.id ? chat.giver : chat.requester;
      document.getElementById('chat-title').textContent  = '@' + other.username;
      document.getElementById('chat-topic').textContent  = chat.infoRequest?.title || '';
      document.getElementById('chat-header-avatar').textContent = other.username[0].toUpperCase();

      msgs.innerHTML = '';
      if (!chat.messages?.length) {
        msgs.innerHTML = `<div class="chat-start-notice">
          <div class="chat-start-icon">💬</div>
          <p>Chat started. Say hello!</p>
        </div>`;
      } else {
        chat.messages.forEach(m => renderMessage(m, true));
        msgs.scrollTop = msgs.scrollHeight;
      }

      socket.emit('join_chat', chatId);
      document.getElementById('msg-input').focus();
    } catch {
      msgs.innerHTML = '<div class="empty-state"><p>Could not load chat</p></div>';
    }
  }

  async function openChatFromRequest(requestId) {
    try {
      const chats = await req('GET', '/chats');
      const chat  = chats.find(c => c.infoRequest?._id === requestId);
      if (chat) openChat(chat._id);
      else toast('Chat not found');
    } catch { toast('Error opening chat'); }
  }

  function closeChat() {
    currentChatId = null;
    showScreen('app');
  }

  function renderMessage(msg, init = false) {
    const msgs  = document.getElementById('messages-container');
    const isMine = (typeof msg.sender === 'string' ? msg.sender : msg.sender?._id) === user.id;
    const div   = document.createElement('div');
    div.className = `msg-row ${isMine ? 'mine' : ''}`;
    div.innerHTML = `
      <div class="msg-bubble">
        ${esc(msg.text)}
        <div class="msg-time">${timeAgo(msg.sentAt)}</div>
      </div>`;
    msgs.appendChild(div);
    if (!init) msgs.scrollTop = msgs.scrollHeight;
  }

  function sendMessage() {
    const input = document.getElementById('msg-input');
    const text  = input.value.trim();
    if (!text || !currentChatId) return;
    socket.emit('send_message', { chatId: currentChatId, text });
    input.value = '';
    // Optimistic render
    renderMessage({ sender: user.id, text, sentAt: new Date() });
  }

  // ──── Post Request ────────────────────────────────────────────
  function showPostModal() {
    document.getElementById('post-title').value = '';
    document.getElementById('post-desc').value  = '';
    document.getElementById('post-amount').value = '';
    showModal('modal-post');
    setTimeout(() => document.getElementById('post-title').focus(), 350);
  }

  async function postRequest() {
    const title       = document.getElementById('post-title').value.trim();
    const description = document.getElementById('post-desc').value.trim();
    const category    = document.getElementById('post-category').value;
    const amount      = document.getElementById('post-amount').value;
    if (!title)       return toast('Please add a title');
    if (!description) return toast('Please add a description');
    const btn = document.querySelector('#modal-post .btn-primary');
    btn.textContent = 'Posting…'; btn.disabled = true;
    try {
      await req('POST', '/requests', { title, description, category, amount: amount ? parseFloat(amount) : 0 });
      hideModal('modal-post');
      toast('✓ Request posted!');
      loadFeed();
      loadMine();
    } catch (e) {
      toast(e.message);
    } finally {
      btn.textContent = 'Post Request'; btn.disabled = false;
    }
  }

  // ──── Apply ───────────────────────────────────────────────────
  function showApply(id, title, desc, amount = 0) {
    applyTargetId = id;
    const amountDisplay = (amount && amount > 0) ? `<div class="apply-amount">💰 Budget: ${amount.toLocaleString()} ETB</div>` : '';
    document.getElementById('apply-request-info').innerHTML =
      `<strong>${esc(title)}</strong>${esc(desc)}${amountDisplay}`;
    document.getElementById('apply-msg').value = '';
    showModal('modal-apply');
  }

  async function submitApply() {
    if (!applyTargetId) return;
    const message = document.getElementById('apply-msg').value.trim();
    const btn = document.querySelector('#modal-apply .btn-primary');
    btn.textContent = 'Sending…'; btn.disabled = true;
    try {
      await req('POST', `/requests/${applyTargetId}/apply`, { message });
      hideModal('modal-apply');
      toast('✓ Application sent!');
      applyTargetId = null;
      loadFeed();
    } catch (e) {
      toast(e.message);
    } finally {
      btn.textContent = 'Send Application'; btn.disabled = false;
    }
  }

  // ──── View Applications ───────────────────────────────────────
  async function viewApps(requestId) {
    const list = document.getElementById('apps-list');
    list.innerHTML = '<div class="loading-state"><div class="spinner"></div></div>';
    showModal('modal-apps');
    try {
      const requests = await req('GET', '/requests/mine');
      const r        = requests.find(x => x._id === requestId);
      if (!r?.applications?.length) {
        list.innerHTML = '<div class="empty-state" style="padding:24px;"><div class="empty-icon">📭</div><p>No applications yet.</p></div>';
        return;
      }
      list.innerHTML = r.applications.map(a => `
        <div class="app-item">
          <div class="avatar-tiny" style="width:32px;height:32px;font-size:12px;flex-shrink:0">${a.applicant.username[0].toUpperCase()}</div>
          <div class="app-item-info">
            <div class="app-name">@${esc(a.applicant.username)}</div>
            <div class="app-msg">${a.message ? '"' + esc(a.message) + '"' : 'No message provided'}</div>
            ${a.status === 'pending' && r.status === 'open'
              ? `<button class="btn-approve" onclick="App.approve('${requestId}','${a._id}')">✓ Approve &amp; Start Chat</button>`
              : `<span class="app-status ${a.status}">${a.status.toUpperCase()}</span>`
            }
          </div>
        </div>`).join('');
    } catch { list.innerHTML = '<div class="empty-state"><p>Error loading</p></div>'; }
  }

  async function approve(requestId, appId) {
    const btn = document.querySelector('.btn-approve');
    if (btn) { btn.textContent = 'Approving…'; btn.disabled = true; }
    try {
      const data = await req('POST', `/requests/${requestId}/approve/${appId}`);
      hideModal('modal-apps');
      toast('✓ Approved! Chat is ready.');
      loadMine();
      loadChats();
      loadProfileStats();
      if (data.chatId) setTimeout(() => openChat(data.chatId), 600);
    } catch (e) { toast(e.message); }
  }

  // ──── Helpers ─────────────────────────────────────────────────
  function showModal(id)  { document.getElementById(id).classList.remove('hidden'); }
  function hideModal(id)  { document.getElementById(id).classList.add('hidden'); }

  function overlayClose(e, id) {
    if (e.target === document.getElementById(id)) hideModal(id);
  }

  async function req(method, path, body, authFlag = true) {
    const headers = { 'Content-Type': 'application/json' };
    if (authFlag && token) headers['Authorization'] = 'Bearer ' + token;
    const res = await fetch(API + path, {
      method, headers,
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  function showError(msg) { document.getElementById('auth-error').textContent = msg; }
  function clearError()   { document.getElementById('auth-error').textContent = ''; }

  let toastTimer;
  function toast(msg, duration = 3000) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), duration);
  }

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function escAttr(str) {
    return esc(str).replace(/'/g,'&#39;');
  }

  function timeAgo(date) {
    if (!date) return '';
    const diff = (Date.now() - new Date(date)) / 1000;
    if (diff < 60)    return 'just now';
    if (diff < 3600)  return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    if (diff < 604800)return Math.floor(diff / 86400) + 'd ago';
    return new Date(date).toLocaleDateString();
  }

  return {
    init, login, register, logout,
    showPage, showPostModal, postRequest,
    showApply, submitApply, viewApps, approve,
    openChat, openChatFromRequest, closeChat, sendMessage,
    showModal, hideModal, overlayClose,
    filterFeed, setCat, toggleNotifications
  };
})();

document.addEventListener('DOMContentLoaded', App.init);
