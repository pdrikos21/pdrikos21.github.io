// Everything that talks to GitHub: reads the page's files and saves changes
// as ordinary git commits. There is no server and no password in the code:
// the key is typed by the owner and sent only to api.github.com.

export const OWNER = 'pdrikos21';
export const REPO = 'pdrikos21.github.io';
const BRANCH = 'main';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;

/** An error with a message that can be shown to the person as it is. */
export class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function call(token, path, options = {}) {
  let response;
  try {
    response = await fetch(API + path, {
      ...options,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new GitHubError('Δεν υπάρχει σύνδεση με το GitHub. Ελέγξτε το internet και δοκιμάστε ξανά.', 0);
  }
  if (response.ok) return response.json();

  const messages = {
    401: 'Το κλειδί δεν είναι σωστό ή έχει λήξει. Φτιάξτε ένα νέο και συνδεθείτε ξανά.',
    403: 'Το κλειδί δεν έχει δικαίωμα αποθήκευσης. Χρειάζεται «Contents: Read and write» για αυτό το repo.',
    404: `Δεν βρέθηκε στο ${OWNER}/${REPO}. Ελέγξτε ότι το κλειδί έχει πρόσβαση σε αυτό το repo.`,
    409: 'Το repo άλλαξε την ίδια στιγμή. Δοκιμάστε ξανά.',
    422: 'Το repo άλλαξε την ίδια στιγμή. Δοκιμάστε ξανά.',
  };
  throw new GitHubError(messages[response.status] ?? `Το GitHub απάντησε με σφάλμα ${response.status}. Δοκιμάστε ξανά σε λίγο.`, response.status);
}

/** Base64 text to bytes. GitHub sends every file as base64. */
function toBytes(base64) {
  return Uint8Array.from(atob(base64.replace(/\s/g, '')), (char) => char.charCodeAt(0));
}

/** Bytes to base64, in pieces, because very long argument lists fail. */
function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

/** Reads content.json straight from the repo (always the newest version). */
export async function loadContent(token) {
  const file = await call(token, `/contents/content.json?ref=${BRANCH}`);
  return { content: JSON.parse(new TextDecoder().decode(toBytes(file.content))), sha: file.sha };
}

/** Reads the current photo. Returns null if the file is missing. */
export async function loadPhoto(token, path) {
  try {
    const file = await call(token, `/contents/${path}?ref=${BRANCH}`);
    return new Blob([toBytes(file.content)], { type: 'image/jpeg' });
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

/**
 * Saves everything in ONE commit, so the page never shows half a change.
 *  - content: the new data of content.json
 *  - loadedSha: the version of content.json that was edited
 *  - newPhoto: { path, blob } or null
 *  - oldPhotoPath: photo file to delete, or null
 * Returns the sha of the new content.json.
 */
export async function saveAll(token, { content, loadedSha, newPhoto, oldPhotoPath }) {
  // Stop if someone (or another tab) changed the page in the meantime.
  const latest = await loadContent(token);
  if (latest.sha !== loadedSha) {
    throw new GitHubError('Η σελίδα άλλαξε από άλλη καρτέλα ή υπολογιστή. Πατήστε «Αναίρεση αλλαγών» για να φορτώσει η νεότερη έκδοση.', 409);
  }

  const post = (path, body) => call(token, path, { method: 'POST', body });
  const upload = async (bytes) => (await post('/git/blobs', { content: toBase64(bytes), encoding: 'base64' })).sha;
  const entry = (path, sha) => ({ path, mode: '100644', type: 'blob', sha });

  const contentSha = await upload(new TextEncoder().encode(`${JSON.stringify(content, null, 2)}\n`));
  const tree = [entry('content.json', contentSha)];
  if (newPhoto) {
    const bytes = new Uint8Array(await newPhoto.blob.arrayBuffer());
    tree.push(entry(newPhoto.path, await upload(bytes)));
  }
  // In the git API, a null sha means "delete this file".
  if (oldPhotoPath) tree.push(entry(oldPhotoPath, null));

  const head = (await call(token, `/git/ref/heads/${BRANCH}`)).object.sha;
  const baseTree = (await call(token, `/git/commits/${head}`)).tree.sha;
  const newTree = (await post('/git/trees', { base_tree: baseTree, tree })).sha;
  const commit = (await post('/git/commits', { message: 'Update page from admin', tree: newTree, parents: [head] })).sha;
  await call(token, `/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: commit } });
  return contentSha;
}
