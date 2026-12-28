// The admin page: edits a copy of content.json in memory, shows it live
// in the preview, and saves it to GitHub only when "Δημοσίευση" is pressed.
import { renderPage, safeUrl } from '../render.js?v=3';
import { GitHubError, OWNER, REPO, loadContent, loadPhoto, saveAll } from './github.js';
import { PhotoCropper } from './photo.js';

const TOKEN_KEY = 'links-admin-token';
const $ = (id) => document.getElementById(id);

let token = '';
let content = null; // the data being edited
let loadedSha = ''; // version of content.json that was loaded
let photoUrl = ''; // what the preview shows as photo
let newPhoto = null; // blob waiting to be published
let savedPhotoPath = ''; // photo file that exists in the repo now
let dirty = false;
let busy = false;

/* ---------- Small helpers ---------- */

/** Creates an element with properties and children. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function button(text, onclick, label) {
  const node = el('button', { type: 'button', textContent: text, onclick });
  if (label) node.setAttribute('aria-label', label);
  return node;
}

function setStatus(id, text, isError = false) {
  $(id).textContent = text;
  $(id).classList.toggle('error', isError);
}

/** Completes an address: "github.com/x" and "me@mail.com" become full links. */
function completeUrl(value) {
  const text = value.trim();
  if (!text || safeUrl(text)) return text;
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return `mailto:${text}`;
  if (/^[^\s/:@]+\.[^\s/:@]{2,}([/?#]\S*)?$/.test(text)) return `https://${text}`;
  return text;
}

const isBadUrl = (url) => Boolean(url) && !safeUrl(url);

/* ---------- State and preview ---------- */

function refresh() {
  renderPage($('preview'), content, photoUrl);
  $('publish').disabled = busy || !dirty;
  $('discard').disabled = busy || !dirty;
}

function changed() {
  dirty = true;
  setStatus('status', 'Υπάρχουν αλλαγές που δεν έχουν δημοσιευτεί.');
  refresh();
}

function setPhotoUrl(blob) {
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = blob ? URL.createObjectURL(blob) : '';
}

/** Shows the crop frame, the published photo or "no photo". */
function showPhotoTool() {
  const cropping = Boolean(newPhoto);
  $('crop').hidden = !cropping;
  $('zoom-field').hidden = !cropping;
  $('current-photo').hidden = cropping || !photoUrl;
  if (photoUrl && !cropping) $('current-photo').src = photoUrl;
  $('no-photo').hidden = Boolean(photoUrl);
  $('remove-photo').disabled = !photoUrl;
  $('pick-photo').textContent = photoUrl ? 'Αλλαγή φωτογραφίας' : 'Επιλογή φωτογραφίας';
}

/* ---------- Sections editor ---------- */

/** Up, down and delete buttons for one item of a list. */
function listButtons(list, index, name) {
  const move = (step) => {
    [list[index], list[index + step]] = [list[index + step], list[index]];
    drawSections();
    changed();
  };
  const up = button('\u2191', () => move(-1), `Πιο πάνω: ${name}`);
  const down = button('\u2193', () => move(1), `Πιο κάτω: ${name}`);
  up.disabled = index === 0;
  down.disabled = index === list.length - 1;
  const remove = button('Διαγραφή', () => {
    list.splice(index, 1);
    drawSections();
    changed();
  }, `Διαγραφή: ${name}`);
  return el('div', { className: 'actions' }, up, down, remove);
}

/** A text field that writes straight into the data. */
function textField(label, object, key, className = 'field', tag = 'input') {
  const input = el(tag, { value: object[key] ?? '' });
  input.addEventListener('input', () => {
    object[key] = input.value;
    changed();
  });
  return el('label', { className }, label, input);
}

function linkEditor(links, index) {
  const link = links[index];
  const urlField = textField('Διεύθυνση (link ή email)', link, 'url', 'field wide');
  const input = urlField.querySelector('input');
  input.placeholder = 'https://…';
  input.inputMode = 'url';
  const hint = el('p', { className: 'hint' });

  const check = () => {
    const bad = isBadUrl(link.url);
    input.setAttribute('aria-invalid', String(bad));
    hint.classList.toggle('error', bad);
    hint.textContent = bad
      ? 'Η διεύθυνση δεν είναι σωστή. Παράδειγμα: https://github.com/pdrikos21'
      : link.url ? '' : 'Χωρίς διεύθυνση, ο σύνδεσμος δεν εμφανίζεται στη σελίδα.';
  };
  input.addEventListener('input', () => { if (!link.url || safeUrl(link.url)) check(); });
  input.addEventListener('change', () => {
    link.url = completeUrl(input.value);
    input.value = link.url;
    check();
    refresh();
  });
  check();

  return el('div', { className: 'link-editor' },
    el('div', { className: 'link-fields' },
      textField('Τίτλος', link, 'label'),
      textField('Σημείωση δεξιά (προαιρετικά)', link, 'note'),
      urlField),
    hint,
    listButtons(links, index, link.label || 'σύνδεσμος'));
}

function sectionEditor(section, index) {
  const name = section.title || `Section ${index + 1}`;
  const visible = el('input', { type: 'checkbox', checked: section.visible !== false });
  visible.addEventListener('change', () => {
    section.visible = visible.checked;
    changed();
  });

  const panel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' },
      el('h2', { textContent: `Section ${index + 1}: ${section.type === 'text' ? 'κείμενο' : 'σύνδεσμοι'}` }),
      listButtons(content.sections, index, name)),
    textField('Τίτλος section (προαιρετικά)', section, 'title'),
    el('label', { className: 'check' }, visible, 'Εμφάνιση στη σελίδα'));

  if (section.type === 'text') {
    panel.append(textField('Κείμενο', section, 'text', 'field', 'textarea'));
  } else {
    section.links.forEach((_, i) => panel.append(linkEditor(section.links, i)));
    const add = button('Προσθήκη συνδέσμου', () => {
      section.links.push({ label: '', url: '', note: '' });
      drawSections();
      changed();
      // Put the cursor in the title of the new link.
      const editors = $('sections').children[index].querySelectorAll('.link-editor');
      editors[editors.length - 1].querySelector('input').focus();
    });
    add.className = 'add-link';
    panel.append(add);
  }
  return panel;
}

function drawSections() {
  $('sections').replaceChildren(...content.sections.map(sectionEditor));
}

function addSection(section) {
  content.sections.push(section);
  drawSections();
  changed();
  $('sections').lastElementChild.scrollIntoView({ block: 'center' });
  $('sections').lastElementChild.querySelector('input').focus({ preventScroll: true });
}

/* ---------- Loading and publishing ---------- */

/** Loads the newest version from GitHub and fills the editor. */
async function load() {
  const loaded = await loadContent(token);
  content = loaded.content;
  loadedSha = loaded.sha;
  savedPhotoPath = '';
  newPhoto = null;
  setPhotoUrl(null);
  if (content.photo) {
    const blob = await loadPhoto(token, content.photo);
    if (blob) {
      savedPhotoPath = content.photo;
      setPhotoUrl(blob);
    }
  }
  dirty = false;
  $('name').value = content.name;
  $('bio').value = content.bio;
  drawSections();
  showPhotoTool();
  setStatus('photo-status', '');
  refresh();
}

/** Waits until the public page serves the version that was just saved. */
async function waitUntilLive(version) {
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    if (dirty || busy) return; // new edits: their own messages matter more
    try {
      const response = await fetch(`../content.json?v=${Date.now()}`, { cache: 'no-store' });
      if ((await response.json()).updated === version) {
        if (!dirty && !busy) setStatus('status', 'Δημοσιεύτηκε. Οι αλλαγές είναι online.');
        return;
      }
    } catch { /* try again in 5 seconds */ }
  }
  if (!dirty && !busy) {
    setStatus('status', 'Οι αλλαγές αποθηκεύτηκαν, αλλά το GitHub αργεί να ανανεώσει τη σελίδα. Δείτε την ξανά σε λίγα λεπτά.');
  }
}

async function publish() {
  if (!content.name.trim()) {
    setStatus('status', 'Συμπληρώστε το όνομα πριν τη δημοσίευση.', true);
    $('name').focus();
    return;
  }
  const bad = document.querySelector('#sections [aria-invalid="true"]');
  if (bad) {
    setStatus('status', 'Διορθώστε τη διεύθυνση που είναι σημειωμένη με κόκκινο.', true);
    bad.focus();
    return;
  }

  busy = true;
  $('editor').inert = true; // no edits while saving
  refresh();
  setStatus('status', 'Αποθήκευση…');
  try {
    const next = structuredClone(content);
    next.updated = new Date().toISOString();
    if (newPhoto) next.photo = `assets/photo-${Date.now()}.jpg`; // new name: no old copy from cache
    else if (!photoUrl) next.photo = '';

    loadedSha = await saveAll(token, {
      content: next,
      loadedSha,
      newPhoto: newPhoto && { path: next.photo, blob: newPhoto },
      oldPhotoPath: savedPhotoPath && savedPhotoPath !== next.photo ? savedPhotoPath : null,
    });
    content.photo = next.photo;
    content.updated = next.updated;
    savedPhotoPath = next.photo;
    newPhoto = null;
    dirty = false;
    showPhotoTool();
    setStatus('status', 'Αποθηκεύτηκε. Το GitHub ανανεώνει τη σελίδα, θέλει περίπου ένα λεπτό…');
    waitUntilLive(next.updated);
  } catch (error) {
    showError('status', error);
  } finally {
    busy = false;
    $('editor').inert = false;
    refresh();
  }
}

function showError(id, error) {
  if (!(error instanceof GitHubError)) console.error(error);
  setStatus(id, error instanceof GitHubError ? error.message : 'Κάτι πήγε στραβά. Ανανεώστε τη σελίδα και δοκιμάστε ξανά.', true);
}

/* ---------- Sign in and out ---------- */

function showLogin(message = '', isError = false) {
  $('editor').hidden = true;
  $('login').hidden = false;
  setStatus('login-status', message, isError);
}

function forgetToken() {
  token = '';
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

/** Tries a key; only a key that works is stored. */
async function signIn(value, remember) {
  token = value;
  setStatus('login-status', 'Σύνδεση…');
  try {
    await load();
  } catch (error) {
    if (error.status === 401) forgetToken();
    showLogin();
    showError('login-status', error);
    return;
  }
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, value);
  $('token').value = '';
  $('login').hidden = true;
  $('editor').hidden = false;
  setStatus('status', '');
}

/* ---------- Events ---------- */

const cropper = new PhotoCropper($('crop'), $('zoom'), updateCrop);

async function updateCrop() {
  newPhoto = await cropper.toBlob();
  setPhotoUrl(newPhoto);
  showPhotoTool();
  changed();
}

$('pick-photo').addEventListener('click', () => $('photo-file').click());
$('photo-file').addEventListener('change', async () => {
  const file = $('photo-file').files[0];
  $('photo-file').value = ''; // so the same file can be picked again
  if (!file) return;
  try {
    await cropper.load(file);
  } catch {
    setStatus('photo-status', 'Το αρχείο δεν άνοιξε ως εικόνα. Επιλέξτε JPG, PNG ή WebP.', true);
    return;
  }
  setStatus('photo-status', '');
  await updateCrop();
});
$('remove-photo').addEventListener('click', () => {
  newPhoto = null;
  setPhotoUrl(null);
  showPhotoTool();
  changed();
});

for (const key of ['name', 'bio']) {
  $(key).addEventListener('input', () => {
    content[key] = $(key).value;
    changed();
  });
}

$('add-links').addEventListener('click', () => addSection({
  type: 'links', title: '', visible: true, links: [{ label: '', url: '', note: '' }],
}));
$('add-text').addEventListener('click', () => addSection({ type: 'text', title: '', visible: true, text: '' }));

$('publish').addEventListener('click', publish);
$('discard').addEventListener('click', async () => {
  try {
    await load();
    setStatus('status', 'Φορτώθηκε η δημοσιευμένη έκδοση.');
  } catch (error) {
    showError('status', error);
  }
});
$('logout').addEventListener('click', () => {
  if (dirty && !confirm('Υπάρχουν αλλαγές που δεν έχουν δημοσιευτεί. Να χαθούν;')) return;
  dirty = false;
  forgetToken();
  showLogin('Αποσυνδεθήκατε.');
});
$('login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  signIn($('token').value.trim(), $('remember').checked);
});
window.addEventListener('beforeunload', (event) => { if (dirty) event.preventDefault(); });

/* ---------- Start ---------- */

$('repo-name').textContent = REPO;
$('token-link').href = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
  name: 'Links page admin',
  description: `Admin page of ${REPO}`,
  target_name: OWNER,
  expires_in: '365',
  contents: 'write',
})}`;

const remembered = localStorage.getItem(TOKEN_KEY);
const stored = remembered ?? sessionStorage.getItem(TOKEN_KEY);
if (stored) signIn(stored, Boolean(remembered));
else showLogin();
