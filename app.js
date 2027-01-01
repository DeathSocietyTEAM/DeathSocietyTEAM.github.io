'use strict';
const OWNER = 'DeathSocietyTEAM', REPO = OWNER + '.github.io';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const WHO = { name: OWNER, email: '374386178+DeathSocietyTEAM@users.noreply.github.com' };
const PART = 12 * 1024 * 1024, MAX = 1024 * 1024 * 1024;
const $ = s => document.querySelector(s);
const wait = ms => new Promise(r => setTimeout(r, ms));
let mods = [], key = '', editing = null, busy = false;

const https = u => { try { return new URL(u).protocol === 'https:' ? u : ''; } catch { return ''; } };
const coverSrc = c => /^covers\/[\w.-]+$/.test(c) ? (fresh[c] || c) : https(c);
const fresh = {}; // covers just uploaded, shown before the site has rebuilt

function el(tag, props, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function card(m) {
  const src = coverSrc(m.cover), page = https(m.page), url = https(m.url);
  const front = el('img', { className: 'front', alt: '', src });
  const cover = el(page ? 'a' : 'div', { className: 'cover' }, el('img', { className: 'back', alt: '', src }), front);
  // Very wide or tall pictures are shown whole instead of being cropped.
  front.onload = () => { const r = front.naturalWidth / front.naturalHeight; cover.classList.toggle('odd', r > 2.5 || r < 1.4); };
  if (page) { cover.href = page; cover.setAttribute('aria-label', m.name + ' page'); }
  const row = el('div', { className: 'row' }, el('a', { className: 'btn', href: url, textContent: 'Download' }));
  if (m.pitcrew) row.append(el('button', { type: 'button', className: 'quiet', textContent: 'Add to PitCrew', onclick: () => pitcrew(m) }));
  if (page) row.append(el('a', { className: 'btn quiet', href: page, textContent: 'How to install' }));
  const art = el('article', {}, cover, el('h2', { textContent: m.name }), el('p', { textContent: m.desc }), row);
  if (key) {
    const box = el('input', { type: 'checkbox', checked: !!m.pitcrew });
    box.onchange = async () => {
      box.disabled = true;
      try { await change(list => { find(list, m.id).pitcrew = box.checked; }, `PitCrew button ${box.checked ? 'on' : 'off'}: ${m.name}`); }
      catch (e) { alertBox(e.message); }
      draw();
    };
    art.append(el('div', { className: 'admin' }, el('label', { className: 'tick' }, box, 'PitCrew button'),
      el('button', { type: 'button', className: 'quiet', textContent: 'Edit', onclick: () => openEdit(m) })));
  }
  return art;
}

function draw() {
  $('#bar').hidden = !key;
  $('#mods').replaceChildren(...(mods.length ? mods.map(card) : [el('p', { textContent: 'No mods here yet.' })]));
}

function alertBox(text) {
  $('#tip h2').textContent = 'That did not work';
  $('#tiptext').textContent = text;
  $('#tip').showModal();
}

function pitcrew(m) {
  $('#tip h2').textContent = 'Add to PitCrew';
  if (/^\d+$/.test(m.modworkshop || '')) {
    location.href = 'pitcrew://install/' + m.modworkshop;
    $('#tiptext').textContent = 'PitCrew is opening and adds the mod by itself. If nothing happens, install PitCrew and start it once, then try again.';
  } else {
    location.href = https(m.url);
    $('#tiptext').textContent = https(m.page) ? 'The zip is downloading. This mod has its own steps, so follow its How to install page before you open PitCrew.'
      : 'The zip is downloading. When it is done, drag it into the PitCrew window, tick the mod, then press Save and Compile.';
  }
  $('#tip').showModal();
}

/* ---- admin: everything below needs a key that GitHub itself accepts ---- */

async function gh(path, method = 'GET', body) {
  let r;
  try {
    r = await fetch(path.startsWith('https') ? path : API + path, {
      method, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/vnd.github+json' },
      body: body && JSON.stringify(body)
    });
  } catch { throw new Error('No connection to GitHub. Check your internet and try again.'); }
  if (r.ok) return r.status === 204 ? null : r.json();
  const err = new Error(r.status === 401 ? 'GitHub does not accept this key. It may have expired, so make a new one.'
    : r.status === 403 || r.status === 404 ? 'This key is not allowed to do that. It needs this site\'s repository and Contents set to read and write.'
    : `GitHub answered with error ${r.status}. Try again in a minute.`);
  err.status = r.status;
  throw err;
}
const maybe = p => p.catch(e => { if (e.status === 404) return null; throw e; });

const toB64 = blob => new Promise((ok, no) => {
  const f = new FileReader();
  f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1));
  f.onerror = () => no(new Error('The file could not be read.'));
  f.readAsDataURL(blob);
});
const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));

async function readList() {
  const f = await gh('/contents/mods.json?ref=main');
  return { list: JSON.parse(fromB64(f.content)), sha: f.sha };
}
function find(list, id) {
  const m = list.find(x => x.id === id);
  if (!m) throw new Error('This mod is no longer in the list. Reload the page.');
  return m;
}
// Always edits the newest list, so a second open tab can't undo changes.
async function change(edit, message) {
  for (let n = 0; ; n++) {
    const { list, sha } = await readList();
    edit(list);
    try {
      await gh('/contents/mods.json', 'PUT', { message, sha, branch: 'main', author: WHO, committer: WHO,
        content: await toB64(new Blob([JSON.stringify(list, null, 2) + '\n'])) });
      mods = list;
      return;
    } catch (e) { if (e.status !== 409 || n > 2) throw e; await wait(800); }
  }
}

async function shrink(file) {
  if (file.type === 'image/gif') {
    if (file.size > 8e6) throw new Error('That GIF is over 8 MB. Pick a smaller one.');
    return { blob: file, ext: 'gif' };
  }
  const img = await createImageBitmap(file).catch(() => { throw new Error('That picture could not be opened. Use a PNG or JPG.'); });
  const k = Math.min(1, 1600 / img.width, 1600 / img.height);
  const c = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { blob: await new Promise(r => c.toBlob(r, 'image/jpeg', .88)), ext: 'jpg' };
}

async function putCover(id, stamp, file) {
  const { blob, ext } = await shrink(file), path = `covers/${id}-${stamp}.${ext}`;
  await gh('/contents/' + path, 'PUT', { message: 'Cover: ' + id, branch: 'main', author: WHO, committer: WHO, content: await toB64(blob) });
  fresh[path] = URL.createObjectURL(blob);
  return path;
}

// Browsers may not send files to GitHub Releases directly. So the zip goes up in
// parts on a temporary branch, and .github/workflows/upload.yml makes the release.
async function putZip(id, stamp, name, file, say) {
  if (!/\.zip$/i.test(file.name)) throw new Error('The mod has to be a .zip file.');
  if (file.size > MAX) throw new Error('The zip is over 1 GB, which is too big for this page.');
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (head[0] !== 80 || head[1] !== 75) throw new Error('That file is not a real zip.');
  const safe = (file.name.replace(/\.zip$/i, '').replace(/[^\w-]+/g, '.').replace(/^[.-]+|[.-]+$/g, '').slice(0, 80) || id) + '.zip';
  const tag = `${id}-${stamp}`, count = Math.ceil(file.size / PART), tree = [];
  const blob = async b => (await gh('/git/blobs', 'POST', { encoding: 'base64', content: await toB64(b) })).sha;
  for (let i = 0; i < count; i++) {
    say(`Uploading the zip: ${Math.round(i / count * 100)}%`, i / count * .9);
    const sha = await blob(file.slice(i * PART, (i + 1) * PART));
    tree.push({ path: `incoming/part-${String(i).padStart(4, '0')}`, mode: '100644', type: 'blob', sha });
  }
  tree.push({ path: 'incoming/info.json', mode: '100644', type: 'blob',
    sha: await blob(new Blob([JSON.stringify({ tag, title: name, file: safe, size: file.size })])) });
  const base = (await gh('/git/ref/heads/main')).object.sha;
  const t = await gh('/git/trees', 'POST', { base_tree: (await gh('/git/commits/' + base)).tree.sha, tree });
  const c = await gh('/git/commits', 'POST', { message: 'Upload ' + tag, tree: t.sha, parents: [base], author: WHO, committer: WHO });
  await gh('/git/refs', 'POST', { ref: 'refs/heads/upload/' + tag, sha: c.sha });
  say('GitHub is putting the zip together. This takes about a minute.', .93);
  for (const end = Date.now() + 15 * 6e4; Date.now() < end;) {
    await wait(5000);
    // Branch first: it is removed only after the release is finished.
    const branch = await maybe(gh('/git/ref/heads/upload/' + tag));
    const rel = await maybe(gh('/releases/tags/' + tag));
    const a = rel && rel.assets.find(x => x.name === safe && x.state === 'uploaded');
    if (a) return a.browser_download_url;
    if (!branch) break;
  }
  throw new Error('GitHub could not finish the upload. Nothing was added to the site. Look under Actions in the repository to see why.');
}

function openEdit(m) {
  editing = m;
  const f = $('#edit form');
  f.reset();
  f.querySelector('h2').textContent = m ? 'Edit mod' : 'Add a mod';
  $('#name').value = m ? m.name : '';
  $('#desc').value = m ? m.desc : '';
  $('#url').value = m ? m.url : '';
  $('#page').value = m && m.page || '';
  $('#pit').checked = !!(m && m.pitcrew);
  $('#mws').value = m && m.modworkshop || '';
  $('#mwsrow').hidden = !$('#pit').checked;
  $('#cover').required = !m;
  $('#del').hidden = !m;
  $('#del').textContent = 'Remove from site';
  say('');
  $('#edit').showModal();
}
function say(text, done) {
  $('#edit .msg').textContent = text;
  const p = $('#edit progress');
  p.hidden = done === undefined;
  p.value = done || 0;
}
function lock(on) {
  busy = on;
  document.querySelectorAll('#edit input, #edit textarea, #edit button').forEach(x => { x.disabled = on; });
}

async function save(ev) {
  ev.preventDefault();
  const m = editing, name = $('#name').value.trim(), desc = $('#desc').value.trim();
  const zip = $('#file').files[0], pic = $('#cover').files[0];
  const link = $('#url').value.trim(), page = $('#page').value.trim();
  if (!name || !desc) return say('Fill in a name and a short description.');
  if (!zip && !link) return say('Pick the mod zip, or paste a download link.');
  if (link && !https(link) || page && !https(page)) return say('Links have to start with https://');
  lock(true);
  try {
    const d = new Date().toISOString(), stamp = d.slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    let id = m && m.id;
    if (!id) {
      const ids = (await readList()).list.map(x => x.id);
      const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'mod';
      id = base;
      for (let n = 2; ids.includes(id); n++) id = `${base}-${n}`;
    }
    const next = { id, name, desc, url: link, page, pitcrew: $('#pit').checked, modworkshop: $('#mws').value.trim() };
    if (zip) next.url = await putZip(id, stamp, name, zip, say);
    say('Saving...', .97);
    if (pic) next.cover = await putCover(id, stamp, pic);
    await change(list => { if (m) Object.assign(find(list, id), next); else list.unshift(next); }, `${m ? 'Edit' : 'Add'}: ${name}`);
    $('#edit').close();
    draw();
  } catch (e) { say(e.message); }
  lock(false);
}

async function remove() {
  const b = $('#del');
  if (b.textContent !== 'Press again to remove') { b.textContent = 'Press again to remove'; return; }
  lock(true);
  try {
    await change(list => { list.splice(list.indexOf(find(list, editing.id)), 1); }, 'Remove: ' + editing.name);
    $('#edit').close();
    draw();
  } catch (e) { say(e.message); }
  lock(false);
}

async function signIn(k) {
  key = k;
  try {
    const me = await gh('https://api.github.com/user');
    const repo = await gh('');
    if (me.login.toLowerCase() !== OWNER.toLowerCase() || !(repo.permissions && repo.permissions.push)) throw new Error('This key does not belong to DeathSocietyTEAM.');
    mods = (await readList()).list;
  } catch (e) { key = ''; throw e; }
}
function forget() { key = ''; localStorage.removeItem('dst-key'); sessionStorage.removeItem('dst-key'); }

async function start() {
  document.querySelectorAll('.close').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  document.querySelectorAll('dialog form').forEach(f => f.addEventListener('submit', e => e.preventDefault()));
  try {
    const r = await fetch('mods.json', { cache: 'no-cache' });
    if (!r.ok) throw 0;
    mods = await r.json();
    draw();
  } catch { $('#mods').replaceChildren(el('p', { textContent: 'The mod list did not load. Reload the page.' })); }

  if (window.top !== window) return; // no admin inside someone else's page
  $('#newkey').href = `https://github.com/settings/personal-access-tokens/new?name=Mod+site+admin&description=Edit+${REPO}&target_name=${OWNER}&expires_in=366&contents=write`;
  $('#add').onclick = () => openEdit(null);
  $('#out').onclick = () => { forget(); draw(); };
  $('#pit').onchange = () => { $('#mwsrow').hidden = !$('#pit').checked; };
  $('#edit form').addEventListener('submit', save);
  $('#edit').addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  $('#del').onclick = remove;
  addEventListener('beforeunload', e => { if (busy) e.preventDefault(); });
  $('#login form').addEventListener('submit', async () => {
    const msg = $('#login .msg'), k = $('#key').value.trim();
    msg.textContent = 'Checking with GitHub...';
    try {
      await signIn(k);
      ($('#stay').checked ? localStorage : sessionStorage).setItem('dst-key', k);
      $('#key').value = msg.textContent = '';
      $('#login').close();
      history.replaceState(null, '', location.pathname);
      draw();
    } catch (e) { msg.textContent = e.message; }
  });
  const ask = () => { if (location.hash === '#admin' && !key && !$('#login').open) $('#login').showModal(); };
  addEventListener('hashchange', ask);
  const old = localStorage.getItem('dst-key') || sessionStorage.getItem('dst-key');
  if (old) try { await signIn(old); draw(); } catch (e) { if (e.status === 401) forget(); }
  ask();
}
start();
