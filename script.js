const CLIENT_ID = '525dc009-269e-4625-9a3a-9bf5d31a76f1';
const REDIRECT_URI = 'https://kwrigley87.github.io/External-Interactions/';
const REGION = 'usw2.pure.cloud';
const SCOPES = [
  'conversations',
  'users:readonly',
  'routing:readonly',
  'quality'
].join(' ');

const OAUTH_URL = `https://login.${REGION}/oauth`;
const PKCE_SESSION_KEY = 'external-interactions.pkce';
let accessToken;

document.addEventListener('DOMContentLoaded', async () => {
  const loginBtn = document.getElementById('loginBtn');
  const loginStatus = document.getElementById('loginStatus');

  loginBtn.addEventListener('click', async () => {
    loginBtn.disabled = true;
    loginStatus.textContent = 'Opening Genesys Cloud…';
    try {
      await startLogin();
    } catch {
      loginStatus.textContent = 'Could not start sign-in. Try again from the HTTPS app URL.';
      loginBtn.disabled = false;
    }
  });

  const callback = new URL(window.location.href);
  const params = new URLSearchParams(callback.search);
  const hasCallback = params.has('code') || params.has('error');
  if (hasCallback) {
    for (const param of ['code', 'state', 'error', 'error_description', 'error_uri']) {
      callback.searchParams.delete(param);
    }
  }
  const hasLegacyToken = new URLSearchParams(callback.hash.slice(1)).has('access_token');
  if (hasLegacyToken) callback.hash = '';
  if (hasCallback || hasLegacyToken) window.history.replaceState(null, '', callback);
  if (!hasCallback) return;

  loginBtn.disabled = true;
  loginStatus.textContent = 'Completing sign-in…';
  try {
    accessToken = await completeLogin(params);
  } catch (error) {
    loginStatus.textContent = error.message;
    loginBtn.disabled = false;
    return;
  }

  try {
    await init();
    document.getElementById('loginSection').hidden = true;
    document.getElementById('app').style.display = 'block';
  } catch (error) {
    console.error('Could not load interaction options:', error);
    document.getElementById('welcome').textContent = '';
    loginStatus.textContent = 'Signed in, but the app could not load. Check your Genesys permissions and try again.';
    loginBtn.disabled = false;
  }
});

function randomHex(byteLength) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function startLogin() {
  const verifier = randomHex(32);
  const state = randomHex(32);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  sessionStorage.setItem(PKCE_SESSION_KEY, JSON.stringify({ state, verifier }));
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  });
  window.location.assign(`${OAUTH_URL}/authorize?${params}`);
}

async function completeLogin(params) {
  const saved = sessionStorage.getItem(PKCE_SESSION_KEY);
  sessionStorage.removeItem(PKCE_SESSION_KEY);
  const pending = JSON.parse(saved);
  if (!pending?.verifier || !pending.state || params.get('state') !== pending.state) {
    throw new Error('Could not match the sign-in response. Start sign-in again in this tab.');
  }
  if (params.has('error') || !params.get('code')) {
    throw new Error('Genesys sign-in was declined or cancelled. Try again.');
  }

  const response = await fetch(`${OAUTH_URL}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code: params.get('code'),
      code_verifier: pending.verifier
    })
  });
  if (!response.ok) {
    throw new Error(`Genesys could not complete sign-in (HTTP ${response.status}). Try again.`);
  }
  const { access_token: token } = await response.json();
  if (typeof token !== 'string' || !token) {
    throw new Error('Genesys did not return an access token. Try again.');
  }
  return token;
}

async function api(path, method = 'GET', body = null) {
  const res = await fetch(`https://api.${REGION}${path}`, {
    method,
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : null
  });

  if (!res.ok) {
    const err = await res.text();
    console.error(`API error [${res.status}]:`, err);
    throw new Error(err);
  }

  return res.json();
}

async function fetchAll(path) {
  let results = [];
  let pageNumber = 1;
  let hasMore = true;

  while (hasMore) {
    const response = await api(`${path}${path.includes('?') ? '&' : '?'}pageSize=100&pageNumber=${pageNumber}`);
    results = results.concat(response.entities);
    hasMore = !!response.nextUri;
    pageNumber++;
  }

  return results;
}

async function init() {
  const userMe = await api('/api/v2/users/me');
  window.loggedInUserId = userMe.id;
  document.getElementById('welcome').textContent = `Welcome, ${userMe.name}!`;

  const [users, queues, forms] = await Promise.all([
    fetchAll('/api/v2/users?state=active'),
    fetchAll('/api/v2/routing/queues'),
    fetchAll('/api/v2/quality/forms/evaluations')
  ]);

  populateSelect('userSelect', users);
  populateSelect('queueSelect', queues);
  populateSelect('formSelect', forms);

  ['userSelect', 'queueSelect', 'formSelect'].forEach(id => {
    new TomSelect(`#${id}`, {
      create: false,
      allowEmptyOption: false,
      placeholder: `Search ${id.replace('Select', '').toLowerCase()}...`
    });
  });

  bindCreateButton();
}

function populateSelect(id, items) {
  const select = document.getElementById(id);
  select.innerHTML = '';

  // Insert empty option first
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = `Select ${id.replace('Select', '').toLowerCase()}...`;
  select.appendChild(placeholder);

  items.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = item.name;
    select.appendChild(opt);
  });
}

function bindCreateButton() {
  const createBtn = document.getElementById('createBtn');
  if (createBtn) {
    createBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await createInteraction();
    });
  }
}

async function createInteraction() {
  const queueId = document.getElementById('queueSelect').value;
  const userId = document.getElementById('userSelect').value;
  const externalRef = document.getElementById('externalRef').value;
  const formId = document.getElementById('formSelect').value;
  const includeEval = document.getElementById('includeEval').checked;
  const statusMsg = document.getElementById('statusMsg');
  statusMsg.textContent = 'Creating dummy interaction...';

  try {
    const convo = await api('/api/v2/conversations/emails', 'POST', {
      queueId: queueId,
      provider: 'QualityForm',
      priority: 0,
      direction: 'inbound',
      fromName: 'External Work',
      attributes: {
        'External Reference': externalRef
      }
    });

    if (!convo.id) throw new Error('Conversation creation failed');

    const convoDetails = await api(`/api/v2/conversations/${convo.id}`);
    const participant = convoDetails.participants[1];
    if (!participant) throw new Error('Second participant not found');

    await api(`/api/v2/conversations/emails/${convo.id}/participants/${participant.id}/replace`, 'POST', {
      userId: userId
    });

    await api(`/api/v2/conversations/emails/${convo.id}`, 'PATCH', {
      state: 'disconnected'
    });

    if (includeEval && formId) {
      const versions = await api(`/api/v2/quality/forms/evaluations/${formId}/versions`);
      const published = versions.entities.filter(v => v.published);
      if (published.length === 0) throw new Error('No published version of the form found');
      const latest = published.sort((a, b) => new Date(b.modifiedDate) - new Date(a.modifiedDate))[0];

      await api(`/api/v2/quality/conversations/${convo.id}/evaluations`, 'POST', {
        evaluationForm: { id: latest.id },
        evaluator: { id: window.loggedInUserId },
        agent: { id: userId }
      });

      statusMsg.textContent = '✅ Dummy interaction and evaluation created!';
    } else {
      statusMsg.textContent = '✅ Dummy interaction created and disconnected!';
    }

  } catch (error) {
    console.error('Error creating interaction:', error);
    statusMsg.textContent = '❌ Failed to create interaction. See console for details.';
  }
}
