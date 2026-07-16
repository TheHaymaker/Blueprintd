const bpId = decodeURIComponent(location.pathname.split('/').pop());
let meta = null;        // { lanes, lines }
let current = null;     // latest blueprint
let viewing = null;     // blueprint being displayed (may be a past revision)
let viewingSha = null;

const $ = (id) => document.getElementById(id);

// --- Rendering ----------------------------------------------------------------

function lineAfterLane(laneId) {
  return meta.lines.find((l) => l.between[0] === laneId) || null;
}

function render(bp) {
  $('doc-title').textContent = bp.title;
  $('doc-id').textContent = bp.id;
  document.title = bp.title + ' — blueprintd';

  const grid = $('bp-grid');
  grid.innerHTML = '';
  const phases = bp.phases || [];
  $('canvas-empty').hidden = phases.length > 0 || (bp.steps || []).length > 0;
  if (!phases.length) return;

  grid.style.gridTemplateColumns = `170px repeat(${phases.length}, minmax(230px, 1fr))`;

  // Header row
  const corner = document.createElement('div');
  corner.className = 'corner';
  grid.append(corner);
  for (const p of phases) {
    const h = document.createElement('div');
    h.className = 'phase-head';
    h.textContent = p.name;
    grid.append(h);
  }

  const stepById = Object.fromEntries((bp.steps || []).map((s) => [s.id, s]));

  for (const lane of meta.lanes) {
    const label = document.createElement('div');
    label.className = 'lane-label';
    label.textContent = lane.name;
    grid.append(label);

    for (const p of phases) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const steps = (bp.steps || []).filter((s) => s.lane === lane.id && s.phaseId === p.id);
      for (const s of steps) cell.append(renderStep(s, bp, stepById));
      grid.append(cell);
    }

    const line = lineAfterLane(lane.id);
    if (line) {
      const el = document.createElement('div');
      el.className = 'bp-line' + (line.id === 'line_of_visibility' ? ' visibility' : '');
      const ruleL = document.createElement('span'); ruleL.className = 'rule';
      const lab = document.createElement('span'); lab.className = 'rule-label';
      lab.textContent = line.name;
      const ruleR = document.createElement('span'); ruleR.className = 'rule';
      el.append(ruleL, lab, ruleR);
      grid.append(el);
    }
  }
}

function renderStep(s, bp, stepById) {
  const card = document.createElement('div');
  card.className = 'step';
  const label = document.createElement('div');
  label.className = 'label';
  label.textContent = s.label;
  card.append(label);
  if (s.description) {
    const d = document.createElement('div');
    d.className = 'desc';
    d.textContent = s.description;
    card.append(d);
  }
  const chips = document.createElement('div');
  chips.className = 'chips';
  for (const sys of s.systems || []) {
    const c = document.createElement('span');
    c.className = 'chip sys';
    c.textContent = sys;
    chips.append(c);
  }
  for (const l of bp.links || []) {
    if (l.fromStepId !== s.id) continue;
    const target = stepById[l.toStepId];
    if (!target) continue;
    const c = document.createElement('span');
    c.className = 'chip ' + (l.type === 'dependency' ? 'dep' : 'flow');
    c.textContent = (l.type === 'dependency' ? '⇢ ' : '→ ') + target.label + (l.label ? ` (${l.label})` : '');
    chips.append(c);
  }
  if (chips.children.length) card.append(chips);
  const idEl = document.createElement('div');
  idEl.className = 'step-id';
  idEl.textContent = s.id;
  card.append(idEl);
  return card;
}

// --- Chat ----------------------------------------------------------------------

function addMsg(cls, text, changes) {
  const el = document.createElement('div');
  el.className = 'msg ' + cls;
  el.textContent = text;
  if (changes && changes.length) {
    const ul = document.createElement('ul');
    ul.className = 'changes';
    for (const c of changes) {
      const li = document.createElement('li');
      li.textContent = c;
      ul.append(li);
    }
    el.append(ul);
  }
  $('chat-log').append(el);
  $('chat-pane').scrollTop = $('chat-pane').scrollHeight;
}

async function sendChat() {
  const input = $('chat-input');
  const message = input.value.trim();
  if (!message) return;
  const author = $('author').value.trim();
  if (author) localStorage.setItem('bpd_author', author);

  addMsg('user', message);
  input.value = '';
  $('chat-spinner').hidden = false;

  try {
    const res = await fetch(`/api/blueprints/${encodeURIComponent(bpId)}/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message, author }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    addMsg('ai', data.reply, data.changes);
    current = data.blueprint;
    if (!viewingSha) {
      viewing = current;
      render(viewing);
    }
    loadHistory();
  } catch (err) {
    addMsg('err', err.message);
  } finally {
    $('chat-spinner').hidden = true;
  }
}

// --- History --------------------------------------------------------------------

async function loadHistory() {
  const res = await fetch(`/api/blueprints/${encodeURIComponent(bpId)}/history`);
  if (!res.ok) return;
  const commits = await res.json();
  const pane = $('history-pane');
  pane.innerHTML = '';
  if (!commits.length) {
    pane.innerHTML = '<p class="empty">No revisions yet.</p>';
    return;
  }
  for (const c of commits) {
    const el = document.createElement('div');
    el.className = 'commit' + (c.sha === viewingSha ? ' active' : '');
    const subject = document.createElement('div');
    subject.className = 'subject';
    subject.textContent = c.message.split('\n')[0];
    const meta2 = document.createElement('div');
    meta2.className = 'meta';
    meta2.textContent = `${c.author} · ${new Date(c.when).toLocaleString()} · ${c.sha.slice(0, 8)}`;
    el.append(subject, meta2);
    el.addEventListener('click', () => viewRevision(c));
    pane.append(el);
  }
}

async function viewRevision(commit) {
  const res = await fetch(`/api/blueprints/${encodeURIComponent(bpId)}/at/${commit.sha}`);
  if (!res.ok) return;
  viewing = await res.json();
  viewingSha = commit.sha;
  $('revision-banner').hidden = false;
  $('revision-label').textContent = `Viewing revision ${commit.sha.slice(0, 8)} — ${commit.author}, ${new Date(commit.when).toLocaleString()}`;
  render(viewing);
  loadHistory();
}

function backToLatest() {
  viewingSha = null;
  viewing = current;
  $('revision-banner').hidden = true;
  render(viewing);
  loadHistory();
}

// --- Wiring ----------------------------------------------------------------------

function switchTab(tab) {
  const chat = tab === 'chat';
  $('tab-chat').classList.toggle('active', chat);
  $('tab-history').classList.toggle('active', !chat);
  $('chat-pane').hidden = !chat;
  $('history-pane').hidden = chat;
  if (!chat) loadHistory();
}

async function boot() {
  $('author').value = localStorage.getItem('bpd_author') || '';
  const [metaRes, bpRes] = await Promise.all([
    fetch('/api/meta'),
    fetch(`/api/blueprints/${encodeURIComponent(bpId)}`),
  ]);
  meta = await metaRes.json();
  if (!bpRes.ok) {
    $('doc-title').textContent = 'Blueprint not found';
    return;
  }
  current = viewing = await bpRes.json();
  render(viewing);
  loadHistory();
}

$('chat-form').addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
$('chat-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
});
$('tab-chat').addEventListener('click', () => switchTab('chat'));
$('tab-history').addEventListener('click', () => switchTab('history'));
$('back-to-latest').addEventListener('click', backToLatest);
$('copy-link').addEventListener('click', async () => {
  await navigator.clipboard.writeText(location.href);
  $('copy-link').textContent = 'Copied';
  setTimeout(() => ($('copy-link').textContent = 'Copy share link'), 1400);
});

boot();
