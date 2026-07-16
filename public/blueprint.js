const bpId = decodeURIComponent(location.pathname.split('/').pop());
let meta = null;        // { lanes, lines }
let current = null;     // latest blueprint
let viewing = null;     // blueprint being displayed (may be a past revision)
let viewingSha = null;
let commits = [];       // history, newest first
let currentDiff = null; // diff of the revision being viewed, when applicable
let stepIndex = {};      // id -> step, for the filter
let zoom = 1;

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const svgEl = (tag, attrs = {}) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
const markerMeta = (id) => (meta.markers || []).find((m) => m.id === id) || null;
const emotionMeta = (id) => (meta.emotions || []).find((e) => e.id === id) || null;

// --- Identity -----------------------------------------------------------------

const getAuthor = () => localStorage.getItem('bpd_author') || '';
function setAuthor(name) {
  const v = (name || '').trim();
  if (v) localStorage.setItem('bpd_author', v);
  else localStorage.removeItem('bpd_author');
  updateIdentityChip();
}
function updateIdentityChip() {
  const name = getAuthor();
  const chip = $('identity-chip');
  chip.textContent = name || 'Set your name';
  chip.classList.toggle('set', !!name);
}
function editIdentity() {
  const form = el('form', 'modal-form');
  form.append(el('h3', null, 'Your name'));
  form.append(el('p', 'modal-hint', 'Used to attribute your commits. Stored on this device only.'));
  const input = el('input');
  input.value = getAuthor();
  input.placeholder = 'e.g. Jordan Rivera';
  form.append(input);
  const actions = el('div', 'modal-actions');
  const save = el('button', 'btn primary', 'Save');
  save.type = 'submit';
  actions.append(save);
  form.append(actions);
  form.addEventListener('submit', (e) => { e.preventDefault(); setAuthor(input.value); closeModal(); });
  openModal(form);
  input.focus();
  input.select();
}

// --- Read-only guard ----------------------------------------------------------

const isReadOnly = () => viewingSha != null;

// --- Modal --------------------------------------------------------------------

function openModal(node) {
  const root = $('modal-root');
  root.innerHTML = '';
  const back = el('div', 'modal-backdrop');
  const box = el('div', 'modal');
  box.append(node);
  back.append(box);
  back.addEventListener('mousedown', (e) => { if (e.target === back) closeModal(); });
  root.append(back);
  root.hidden = false;
}
function closeModal() {
  const root = $('modal-root');
  root.hidden = true;
  root.innerHTML = '';
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

// --- Toast --------------------------------------------------------------------

function toast(msg, kind = 'info') {
  let box = $('toast');
  if (!box) { box = el('div'); box.id = 'toast'; document.body.append(box); }
  const t = el('div', 'toast-item ' + kind, msg);
  box.append(t);
  setTimeout(() => t.remove(), 3200);
}

// --- Ops (direct manipulation) ------------------------------------------------

async function applyOp(op, args) {
  const res = await fetch(`/api/blueprints/${encodeURIComponent(bpId)}/op`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op, args, author: getAuthor() }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Operation failed');
  current = viewing = data.blueprint;
  render(viewing);
  loadHistory();
  return data;
}

// --- Rendering ----------------------------------------------------------------

function lineAfterLane(laneId) {
  return meta.lines.find((l) => l.between[0] === laneId) || null;
}

function stepDiffClass(id) {
  if (!currentDiff) return '';
  const d = currentDiff.steps;
  if (d.added.includes(id)) return ' added';
  if (d.moved.includes(id)) return ' moved';
  if (d.updated.includes(id)) return ' updated';
  return '';
}

function render(bp) {
  $('doc-title').textContent = bp.title;
  $('doc-id').textContent = bp.id;
  document.title = bp.title + ' — blueprintd';
  renderContext(bp);

  const grid = $('bp-grid');
  grid.innerHTML = '';
  stepIndex = Object.fromEntries((bp.steps || []).map((s) => [s.id, s]));
  const phases = bp.phases || [];
  const emptyBoard = phases.length === 0 && (bp.steps || []).length === 0;
  $('canvas-empty').hidden = !emptyBoard;
  $('canvas-toolbar').hidden = emptyBoard;
  renderPromptChips(emptyBoard);
  if (!phases.length) { refreshArrows(); return; }

  grid.style.gridTemplateColumns = `170px repeat(${phases.length}, minmax(230px, 1fr))`;

  // Header row
  const corner = el('div', 'corner');
  grid.append(corner);
  phases.forEach((p, i) => {
    const h = el('div', 'phase-head', p.name);
    h.dataset.id = p.id;
    if (currentDiff && currentDiff.phases.added.includes(p.id)) h.classList.add('added');
    else if (currentDiff && currentDiff.phases.updated.includes(p.id)) h.classList.add('updated');
    if (!isReadOnly()) {
      h.classList.add('editable');
      h.title = 'Edit phase';
      h.addEventListener('click', () => openPhaseMenu(p, i, phases.length));
    }
    grid.append(h);
  });

  for (const lane of meta.lanes) {
    const label = el('div', 'lane-label', lane.name);
    grid.append(label);

    for (const p of phases) {
      const cell = el('div', 'cell');
      const steps = (bp.steps || []).filter((s) => s.lane === lane.id && s.phaseId === p.id);
      for (const s of steps) cell.append(renderStep(s, bp));
      if (!isReadOnly()) {
        const add = el('button', 'add-step', '+ step');
        add.type = 'button';
        add.addEventListener('click', () => openStepEditor(null, { lane: lane.id, phaseId: p.id }));
        cell.append(add);
      }
      grid.append(cell);
    }

    const line = lineAfterLane(lane.id);
    if (line) {
      const wrap = el('div', 'bp-line' + (line.id === 'line_of_visibility' ? ' visibility' : ''));
      wrap.append(el('span', 'rule'), el('span', 'rule-label', line.name), el('span', 'rule'));
      grid.append(wrap);
    }
  }

  populateFilters(bp);
  applyFilter();
}

// Persona + scenario banner: a blueprint depicts one persona living one scenario.
function renderContext(bp) {
  const bar = $('context-bar');
  const text = $('context-text');
  const editBtn = $('context-edit');
  const persona = (bp.persona || '').trim();
  const scenario = (bp.scenario || '').trim();
  const hasContext = persona || scenario;
  const editable = !isReadOnly();
  if (!hasContext && !editable) { bar.hidden = true; return; }
  bar.hidden = false;
  const parts = [];
  if (persona) parts.push(`Persona: ${persona}`);
  if (scenario) parts.push(`Scenario: ${scenario}`);
  text.textContent = parts.length
    ? parts.join('  ·  ')
    : 'No persona or scenario set — a blueprint should depict one persona living one scenario.';
  text.classList.toggle('muted', !parts.length);
  editBtn.hidden = !editable;
  editBtn.textContent = parts.length ? 'Edit' : '+ Add persona & scenario';
}

function openContextEditor() {
  const bp = viewing || current;
  const form = el('form', 'modal-form');
  form.append(el('h3', null, 'Blueprint context'));
  form.append(el('p', 'modal-hint', 'A service blueprint depicts one persona living through one specific scenario. Naming them keeps the board focused.'));
  const persona = el('input');
  persona.placeholder = 'e.g. Business traveler arriving late';
  persona.value = bp.persona || '';
  form.append(field('Persona', persona));
  const scenario = el('input');
  scenario.placeholder = 'e.g. Books online, checks in at the desk';
  scenario.value = bp.scenario || '';
  form.append(field('Scenario', scenario));
  const actions = el('div', 'modal-actions');
  actions.append(el('span', 'spacer'));
  const cancel = el('button', 'btn', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', closeModal);
  const save = el('button', 'btn primary', 'Save');
  save.type = 'submit';
  actions.append(cancel, save);
  form.append(actions);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    closeModal();
    try { await applyOp('set_context', { persona: persona.value.trim(), scenario: scenario.value.trim() }); toast('Context updated'); }
    catch (err) { toast(err.message, 'err'); }
  });
  openModal(form);
  persona.focus();
}

function renderStep(s, bp) {
  const card = el('div', 'step' + stepDiffClass(s.id));
  card.dataset.id = s.id;

  const markers = (s.markers || []).map(markerMeta).filter(Boolean);
  const emo = s.emotion ? emotionMeta(s.emotion) : null;
  if (markers.length || emo) {
    const flags = el('div', 'flags');
    for (const m of markers) {
      const b = el('span', 'marker ' + m.id, m.symbol);
      b.title = `${m.name} — ${m.description}`;
      flags.append(b);
    }
    if (emo) {
      const e = el('span', 'emotion', emo.emoji);
      e.title = 'Customer: ' + emo.label;
      flags.append(e);
    }
    card.append(flags);
  }

  card.append(el('div', 'label', s.label));
  if (s.description) card.append(el('div', 'desc', s.description));

  const chips = el('div', 'chips');
  if (s.owner) chips.append(el('span', 'chip owner', '@ ' + s.owner));
  if (s.duration) chips.append(el('span', 'chip dur', s.duration));
  for (const sys of s.systems || []) chips.append(el('span', 'chip sys', sys));
  if (chips.children.length) card.append(chips);

  card.append(el('div', 'step-id', s.id));

  if (!isReadOnly()) {
    card.classList.add('editable');
    card.title = 'Edit step';
    card.addEventListener('click', () => openStepEditor(s));
  }
  return card;
}

// --- Step editor --------------------------------------------------------------

function openStepEditor(step, seed) {
  const isNew = !step;
  const form = el('form', 'modal-form');
  form.append(el('h3', null, isNew ? 'Add step' : 'Edit step'));

  const label = el('input');
  label.placeholder = 'Short verb-first label';
  label.value = step?.label || '';
  form.append(field('Label', label));

  const desc = el('textarea');
  desc.value = step?.description || '';
  form.append(field('Description', desc));

  const systems = el('input');
  systems.placeholder = 'Comma-separated, e.g. Opera PMS, Stripe';
  systems.value = (step?.systems || []).join(', ');
  form.append(field('Systems', systems));

  const laneSel = el('select');
  for (const l of meta.lanes) {
    const o = el('option', null, l.name);
    o.value = l.id;
    if ((step?.lane || seed?.lane) === l.id) o.selected = true;
    laneSel.append(o);
  }
  form.append(field('Lane', laneSel));

  const phaseSel = el('select');
  for (const p of (current.phases || [])) {
    const o = el('option', null, p.name);
    o.value = p.id;
    if ((step?.phaseId || seed?.phaseId) === p.id) o.selected = true;
    phaseSel.append(o);
  }
  form.append(field('Phase', phaseSel));

  const owner = el('input');
  owner.placeholder = 'Accountable role or team, e.g. Front Desk';
  owner.value = step?.owner || '';
  form.append(field('Owner', owner));

  const duration = el('input');
  duration.placeholder = 'e.g. ~2 min, 24 h SLA';
  duration.value = step?.duration || '';
  form.append(field('Duration', duration));

  const emotionSel = el('select');
  const none = el('option', null, '— none —');
  none.value = '';
  emotionSel.append(none);
  for (const e of (meta.emotions || [])) {
    const o = el('option', null, `${e.emoji}  ${e.label}`);
    o.value = e.id;
    if (step?.emotion === e.id) o.selected = true;
    emotionSel.append(o);
  }
  form.append(field('Customer emotion', emotionSel));

  const markerWrap = el('div', 'marker-picker');
  const selectedMarkers = new Set(step?.markers || []);
  const markerBoxes = [];
  for (const m of (meta.markers || [])) {
    const lab = el('label', 'marker-option');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.value = m.id;
    cb.checked = selectedMarkers.has(m.id);
    lab.append(cb, el('span', 'marker-option-label', `${m.symbol}  ${m.name}`));
    lab.title = m.description;
    markerWrap.append(lab);
    markerBoxes.push(cb);
  }
  form.append(field('Markers', markerWrap));

  const actions = el('div', 'modal-actions');
  if (!isNew) {
    const del = el('button', 'btn danger', 'Delete');
    del.type = 'button';
    del.addEventListener('click', async () => {
      closeModal();
      try { await applyOp('remove_step', { step: step.id }); toast('Step deleted'); }
      catch (err) { toast(err.message, 'err'); }
    });
    actions.append(del);
  }
  actions.append(el('span', 'spacer'));
  const cancel = el('button', 'btn', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', closeModal);
  const save = el('button', 'btn primary', isNew ? 'Add' : 'Save');
  save.type = 'submit';
  actions.append(cancel, save);
  form.append(actions);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const sys = systems.value.split(',').map((x) => x.trim()).filter(Boolean);
    const markers = markerBoxes.filter((c) => c.checked).map((c) => c.value);
    closeModal();
    try {
      if (isNew) {
        await applyOp('add_step', {
          phase: phaseSel.value, lane: laneSel.value,
          label: label.value.trim(), description: desc.value.trim(), systems: sys,
          owner: owner.value.trim(), duration: duration.value.trim(),
          emotion: emotionSel.value, markers,
        });
        toast('Step added');
      } else {
        await applyOp('update_step', {
          step: step.id, label: label.value.trim(), description: desc.value.trim(),
          systems: sys, lane: laneSel.value, phase: phaseSel.value,
          owner: owner.value.trim(), duration: duration.value.trim(),
          emotion: emotionSel.value, markers,
        });
        toast('Step updated');
      }
    } catch (err) { toast(err.message, 'err'); }
  });

  openModal(form);
  label.focus();
}

function field(labelText, control) {
  const wrap = el('label', 'modal-field');
  wrap.append(el('span', 'modal-label', labelText), control);
  return wrap;
}

// --- Phase editor -------------------------------------------------------------

function openPhaseMenu(phase, index, total) {
  const form = el('form', 'modal-form');
  form.append(el('h3', null, 'Edit phase'));
  const name = el('input');
  name.value = phase.name;
  form.append(field('Name', name));

  const move = el('div', 'modal-actions');
  const left = el('button', 'btn', '← Move left');
  left.type = 'button';
  left.disabled = index === 0;
  left.addEventListener('click', async () => { closeModal(); await tryOp('move_phase', { phase: phase.id, position: index - 1 }); });
  const right = el('button', 'btn', 'Move right →');
  right.type = 'button';
  right.disabled = index >= total - 1;
  right.addEventListener('click', async () => { closeModal(); await tryOp('move_phase', { phase: phase.id, position: index + 1 }); });
  move.append(left, right);
  form.append(move);

  const actions = el('div', 'modal-actions');
  const del = el('button', 'btn danger', 'Delete phase');
  del.type = 'button';
  del.addEventListener('click', async () => {
    closeModal();
    if (confirm(`Delete phase “${phase.name}” and all its steps?`)) await tryOp('remove_phase', { phase: phase.id });
  });
  actions.append(del, el('span', 'spacer'));
  const cancel = el('button', 'btn', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', closeModal);
  const save = el('button', 'btn primary', 'Rename');
  save.type = 'submit';
  actions.append(cancel, save);
  form.append(actions);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    closeModal();
    await tryOp('rename_phase', { phase: phase.id, name: name.value.trim() });
  });

  openModal(form);
}

async function tryOp(op, args) {
  try { await applyOp(op, args); toast('Applied'); }
  catch (err) { toast(err.message, 'err'); }
}

// --- Arrows -------------------------------------------------------------------

function refreshArrows() {
  const svg = $('bp-arrows');
  svg.innerHTML = '';
  const grid = $('bp-grid');
  const links = (viewing && viewing.links) || [];
  if (!links.length) { svg.setAttribute('width', 0); svg.setAttribute('height', 0); return; }

  const w = grid.scrollWidth, h = grid.scrollHeight;
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  const defs = svgEl('defs');
  for (const [id, cls] of [['ah-flow', 'flow'], ['ah-dep', 'dependency']]) {
    const m = svgEl('marker', { id, markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto', markerUnits: 'userSpaceOnUse' });
    m.append(svgEl('path', { d: 'M0,0 L8,4 L0,8 Z', class: 'arrowhead ' + cls }));
    defs.append(m);
  }
  svg.append(defs);

  const wrapRect = $('zoom-wrap').getBoundingClientRect();
  const box = (id) => {
    const card = grid.querySelector(`.step[data-id="${id}"]`);
    if (!card) return null;
    const r = card.getBoundingClientRect();
    const left = (r.left - wrapRect.left) / zoom;
    const top = (r.top - wrapRect.top) / zoom;
    const width = r.width / zoom, height = r.height / zoom;
    return { left, top, width, height, right: left + width, bottom: top + height, cx: left + width / 2, cy: top + height / 2, dimmed: card.classList.contains('dimmed') };
  };

  for (const l of links) {
    const a = box(l.fromStepId), b = box(l.toStepId);
    if (!a || !b) continue;
    let x1, y1, x2, y2;
    if (Math.abs(b.cx - a.cx) >= Math.abs(b.cy - a.cy)) {
      if (b.cx >= a.cx) { x1 = a.right; x2 = b.left; } else { x1 = a.left; x2 = b.right; }
      y1 = a.cy; y2 = b.cy;
    } else {
      if (b.cy >= a.cy) { y1 = a.bottom; y2 = b.top; } else { y1 = a.top; y2 = b.bottom; }
      x1 = a.cx; x2 = b.cx;
    }
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const cls = l.type === 'dependency' ? 'dependency' : 'flow';
    const path = svgEl('path', {
      d: `M ${x1} ${y1} Q ${mx} ${y1}, ${mx} ${my} T ${x2} ${y2}`,
      class: 'arrow ' + cls + (a.dimmed || b.dimmed ? ' dimmed' : ''),
      'marker-end': `url(#${cls === 'dependency' ? 'ah-dep' : 'ah-flow'})`,
    });
    svg.append(path);
  }
}

// --- Filters ------------------------------------------------------------------

function populateFilters(bp) {
  const laneSel = $('filter-lane');
  if (laneSel.options.length <= 1) {
    for (const l of meta.lanes) {
      const o = el('option', null, l.name); o.value = l.id; laneSel.append(o);
    }
  }
  const markerSel = $('filter-marker');
  if (markerSel.options.length <= 1) {
    for (const m of (meta.markers || [])) {
      const o = el('option', null, `${m.symbol}  ${m.name}`); o.value = m.id; markerSel.append(o);
    }
  }
  const sysSel = $('filter-system');
  const prev = sysSel.value;
  const systems = [...new Set((bp.steps || []).flatMap((s) => s.systems || []))].sort();
  sysSel.innerHTML = '<option value="">All systems</option>';
  for (const s of systems) { const o = el('option', null, s); o.value = s; sysSel.append(o); }
  sysSel.value = systems.includes(prev) ? prev : '';
}

function applyFilter() {
  const text = $('filter-text').value.trim().toLowerCase();
  const lane = $('filter-lane').value;
  const sys = $('filter-system').value;
  const marker = $('filter-marker').value;
  const active = !!(text || lane || sys || marker);
  for (const card of $('bp-grid').querySelectorAll('.step')) {
    const s = stepIndex[card.dataset.id];
    if (!s) continue;
    let show = true;
    if (lane && s.lane !== lane) show = false;
    if (sys && !(s.systems || []).includes(sys)) show = false;
    if (marker && !(s.markers || []).includes(marker)) show = false;
    if (text && !`${s.label} ${s.description || ''} ${(s.systems || []).join(' ')} ${s.owner || ''}`.toLowerCase().includes(text)) show = false;
    card.classList.toggle('dimmed', active && !show);
  }
  refreshArrows();
}

// --- Zoom ---------------------------------------------------------------------

function setZoom(z) {
  zoom = Math.max(0.3, Math.min(2, z));
  $('zoom-wrap').style.transform = `scale(${zoom})`;
  $('zoom-level').textContent = Math.round(zoom * 100) + '%';
  refreshArrows();
}
function fitZoom() {
  const gw = $('bp-grid').scrollWidth || 1;
  const pw = $('bp-grid').parentElement.parentElement.clientWidth - 8;
  setZoom(Math.min(1, pw / gw));
}

// --- Prompt chips -------------------------------------------------------------

const PROMPT_EXAMPLES = [
  'Add phases Discover, Book, and Arrive',
  'Map the front of house for check-in',
  'Add a backstage step: housekeeping preps the room',
  'Link the desk greeting to the Opera PMS lookup',
  'Mark the front-desk queue as a wait and a pain point',
  'Set the persona to a late business traveler',
];
function renderPromptChips(show) {
  const box = $('prompt-chips');
  box.hidden = !show || isReadOnly();
  if (box.hidden) return;
  box.innerHTML = '';
  box.append(el('span', 'chips-label', 'Try:'));
  for (const p of PROMPT_EXAMPLES) {
    const c = el('button', 'prompt-chip', p);
    c.type = 'button';
    c.addEventListener('click', () => { $('chat-input').value = p; $('chat-input').focus(); });
    box.append(c);
  }
}

// --- Chat (streaming) ---------------------------------------------------------

function addMsg(cls, text, changes) {
  const node = el('div', 'msg ' + cls, text);
  if (changes && changes.length) {
    const ul = el('ul', 'changes');
    for (const c of changes) ul.append(el('li', null, c));
    node.append(ul);
  }
  $('chat-log').append(node);
  $('chat-pane').scrollTop = $('chat-pane').scrollHeight;
  return node;
}

function applyChatResult(data) {
  current = data.blueprint;
  if (!viewingSha) { viewing = current; render(viewing); }
  loadHistory();
}

function handleSSE(chunk, ctx) {
  let event = 'message', data = '';
  for (const line of chunk.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data += line.slice(5).trim();
  }
  if (!data) return;
  let payload;
  try { payload = JSON.parse(data); } catch { return; }
  if (event === 'progress') {
    if (!ctx.progress) {
      ctx.progress = addMsg('ai working', 'Applying…');
      ctx.list = el('ul', 'changes');
      ctx.progress.append(ctx.list);
    }
    ctx.list.append(el('li', null, payload.summary));
    $('chat-pane').scrollTop = $('chat-pane').scrollHeight;
  } else if (event === 'done') {
    if (ctx.progress) ctx.progress.remove();
    addMsg('ai', payload.reply || (payload.changes?.length ? 'Done.' : 'No changes made.'), payload.changes);
    applyChatResult(payload);
  } else if (event === 'error') {
    if (ctx.progress) ctx.progress.remove();
    addMsg('err', payload.error || 'Request failed');
  }
}

async function sendChat() {
  const input = $('chat-input');
  const message = input.value.trim();
  if (!message) return;

  addMsg('user', message);
  input.value = '';
  $('chat-spinner').hidden = false;

  try {
    const res = await fetch(`/api/blueprints/${encodeURIComponent(bpId)}/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({ message, author: getAuthor() }),
    });

    const ct = res.headers.get('content-type') || '';
    if (!res.ok && !ct.includes('event-stream')) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Request failed');
    }
    if (!ct.includes('event-stream') || !res.body) {
      // Fallback: non-streaming JSON.
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      addMsg('ai', data.reply, data.changes);
      applyChatResult(data);
      return;
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const ctx = {};
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        handleSSE(buf.slice(0, idx), ctx);
        buf = buf.slice(idx + 2);
      }
    }
    if (buf.trim()) handleSSE(buf, ctx);
  } catch (err) {
    addMsg('err', err.message);
  } finally {
    $('chat-spinner').hidden = true;
  }
}

// --- History & diff -----------------------------------------------------------

async function loadHistory() {
  const res = await fetch(`/api/blueprints/${encodeURIComponent(bpId)}/history`);
  if (!res.ok) return;
  commits = await res.json();
  $('undo-btn').hidden = isReadOnly() || commits.length < 2;

  const pane = $('history-pane');
  pane.innerHTML = '';
  if (!commits.length) { pane.innerHTML = '<p class="empty">No revisions yet.</p>'; return; }

  for (const c of commits) {
    const row = el('div', 'commit' + (c.sha === viewingSha ? ' active' : ''));
    row.append(el('div', 'subject', c.message.split('\n')[0]));
    row.append(el('div', 'meta', `${c.author} · ${new Date(c.when).toLocaleString()} · ${c.sha.slice(0, 8)}`));
    if (c.sha === viewingSha && currentDiff) row.append(diffSummary(currentDiff));
    row.addEventListener('click', () => viewRevision(c));
    pane.append(row);
  }
}

function diffSummary(d) {
  const parts = [];
  const s = d.steps;
  if (s.added.length) parts.push(`+${s.added.length} added`);
  if (s.updated.length) parts.push(`~${s.updated.length} edited`);
  if (s.moved.length) parts.push(`⇄${s.moved.length} moved`);
  if (s.removed.length) parts.push(`−${s.removed.length} removed`);
  return el('div', 'commit-diff', parts.join(' · ') || 'No step changes');
}

async function viewRevision(commit) {
  const [bpRes, diffRes] = await Promise.all([
    fetch(`/api/blueprints/${encodeURIComponent(bpId)}/at/${commit.sha}`),
    fetch(`/api/blueprints/${encodeURIComponent(bpId)}/diff/${commit.sha}`),
  ]);
  if (!bpRes.ok) return;
  viewing = await bpRes.json();
  viewingSha = commit.sha;
  currentDiff = diffRes.ok ? await diffRes.json() : null;
  $('revision-banner').hidden = false;
  $('revision-label').textContent = `Viewing revision ${commit.sha.slice(0, 8)} — ${commit.author}, ${new Date(commit.when).toLocaleString()}`;
  render(viewing);
  loadHistory();
}

function backToLatest() {
  viewingSha = null;
  currentDiff = null;
  viewing = current;
  $('revision-banner').hidden = true;
  render(viewing);
  loadHistory();
}

async function restoreRevision() {
  if (!viewingSha) return;
  const sha = viewingSha;
  const res = await fetch(`/api/blueprints/${encodeURIComponent(bpId)}/restore/${sha}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ author: getAuthor() }),
  });
  const data = await res.json();
  if (!res.ok) { toast(data.error || 'Restore failed', 'err'); return; }
  current = data.blueprint;
  backToLatest();
  toast(`Restored revision ${sha.slice(0, 8)}`);
}

async function undoLast() {
  if (commits.length < 2) return;
  const target = commits[1]; // state before the most recent change
  if (!confirm('Undo the most recent change?')) return;
  const res = await fetch(`/api/blueprints/${encodeURIComponent(bpId)}/restore/${target.sha}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ author: getAuthor() }),
  });
  const data = await res.json();
  if (!res.ok) { toast(data.error || 'Undo failed', 'err'); return; }
  current = viewing = data.blueprint;
  render(viewing);
  loadHistory();
  toast('Change undone');
}

// --- Tabs & wiring ------------------------------------------------------------

function switchTab(tab) {
  const chat = tab === 'chat';
  $('tab-chat').classList.toggle('active', chat);
  $('tab-history').classList.toggle('active', !chat);
  $('chat-pane').hidden = !chat;
  $('history-pane').hidden = chat;
  if (!chat) loadHistory();
}

async function boot() {
  updateIdentityChip();
  const [metaRes, bpRes] = await Promise.all([
    fetch('/api/meta'),
    fetch(`/api/blueprints/${encodeURIComponent(bpId)}`),
  ]);
  meta = await metaRes.json();
  if (!bpRes.ok) { $('doc-title').textContent = 'Blueprint not found'; return; }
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
$('restore-rev').addEventListener('click', restoreRevision);
$('undo-btn').addEventListener('click', undoLast);
$('identity-chip').addEventListener('click', editIdentity);
$('export-btn').addEventListener('click', () => window.print());
$('filter-text').addEventListener('input', applyFilter);
$('filter-lane').addEventListener('change', applyFilter);
$('filter-system').addEventListener('change', applyFilter);
$('filter-marker').addEventListener('change', applyFilter);
$('context-edit').addEventListener('click', openContextEditor);
$('zoom-in').addEventListener('click', () => setZoom(zoom + 0.1));
$('zoom-out').addEventListener('click', () => setZoom(zoom - 0.1));
$('zoom-fit').addEventListener('click', fitZoom);
$('copy-link').addEventListener('click', async () => {
  await navigator.clipboard.writeText(location.href);
  $('copy-link').textContent = 'Copied';
  setTimeout(() => ($('copy-link').textContent = 'Copy share link'), 1400);
});
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(refreshArrows, 120); });

boot();
