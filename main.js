// Public page: loads content.json and draws it over the moving background.
import { startBackground } from './background.js';
import { renderPage } from './render.js?v=3';

const root = document.getElementById('page');
startBackground();

try {
  // "no-cache" asks the server for a newer version on every visit,
  // so changes made in the admin page show up without a hard refresh.
  const response = await fetch('content.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const content = await response.json();
  document.title = content.name;
  renderPage(root, content, content.photo);
} catch (error) {
  console.error(error);
  const message = document.createElement('p');
  message.className = 'fallback';
  message.append('The page could not load. Refresh to try again, or visit ');
  const link = document.createElement('a');
  link.href = 'https://github.com/pdrikos21';
  link.textContent = 'github.com/pdrikos21';
  message.append(link, '.');
  root.replaceChildren(message);
}
