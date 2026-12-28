// Draws the page from the data of content.json.
// Shared by the public page and by the live preview of the admin page,
// so the preview is always exactly what visitors will see.

// Only these kinds of links are allowed (blocks e.g. "javascript:").
const SAFE_PROTOCOLS = ['https:', 'http:', 'mailto:', 'tel:'];

/** Returns the url if it is complete and safe, otherwise an empty string. */
export function safeUrl(url) {
  try {
    return SAFE_PROTOCOLS.includes(new URL(url).protocol) ? url : '';
  } catch {
    return '';
  }
}

/** Small helper: creates an element with a class and (safe, plain) text. */
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Simple line icons, drawn on a 24x24 grid.
const ICONS = {
  code: 'M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15',
  person: 'M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5ZM4.5 20c.6-3.6 3.6-5.5 7.5-5.5s6.9 1.9 7.5 5.5',
  mail: 'M3.5 6.5h17v11h-17zM4 7l8 6.5L20 7',
  phone: 'M7.5 3.5h9v17h-9zM11 17.5h2',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  check: 'm5 12.5 4.5 4.5L19 7.5',
};

function icon(name) {
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svgNamespace, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** Chooses the icon from the address, so the admin has nothing extra to fill in. */
function iconName(url) {
  if (url.startsWith('mailto:')) return 'mail';
  if (url.startsWith('tel:')) return 'phone';
  const host = new URL(url).hostname;
  if (/(^|\.)(github\.com|gitlab\.com)$/.test(host)) return 'code';
  if (/(^|\.)linkedin\.com$/.test(host)) return 'person';
  return 'globe';
}

/** One link of the page. */
function linkRow({ label, note, url }) {
  const row = element('li', 'row');
  const link = element('a', 'link');
  link.href = url;
  const texts = element('span', 'texts');
  texts.append(element('span', 'label', label || url));
  if (note) texts.append(element('span', 'note', note));
  link.append(icon(iconName(url)), texts);
  row.append(link);

  // The light of the hover effect grows from the point where the pointer enters.
  const setOrigin = (event) => {
    const box = row.getBoundingClientRect();
    row.style.setProperty('--x', `${event.clientX - box.left}px`);
    row.style.setProperty('--y', `${event.clientY - box.top}px`);
  };
  row.addEventListener('pointerenter', setOrigin);
  row.addEventListener('pointerleave', setOrigin);

  if (url.startsWith('mailto:')) {
    // Many computers have no mail app, so the address can also be copied.
    const address = decodeURIComponent(url.slice(7).split('?')[0]);
    const copy = element('button', 'copy');
    const show = (name, text) => {
      copy.replaceChildren(icon(name));
      copy.setAttribute('aria-label', text);
      copy.title = text;
    };
    copy.type = 'button';
    show('copy', `Copy ${address}`);
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(address);
        show('check', 'Copied');
      } catch {
        window.prompt('Copy the address:', address);
      }
      setTimeout(() => show('copy', `Copy ${address}`), 2000);
    });
    row.append(copy);
  } else if (url.startsWith('http')) {
    link.target = '_blank';
    link.rel = 'me noopener noreferrer';
  }
  return row;
}

/** One section, or null when it is hidden or has nothing to show. */
function sectionBlock(section) {
  if (section.visible === false) return null;
  const block = element('section', 'section');
  if (section.title) block.append(element('h2', 'section-title', section.title));

  if (section.type === 'text') {
    if (!section.text) return null;
    block.append(element('p', 'text', section.text));
    return block;
  }

  // Links without a valid address yet are skipped.
  const links = (section.links ?? []).filter((link) => safeUrl(link.url));
  if (links.length === 0) return null;
  const list = element('ul', 'links');
  list.append(...links.map(linkRow));
  block.append(list);
  return block;
}

/**
 * Draws the whole page inside "root".
 * photoSrc is separate from content.photo, because the admin page
 * previews a photo that is not uploaded yet.
 */
export function renderPage(root, content, photoSrc) {
  const sheet = element('article', 'sheet');

  const intro = element('header', 'intro');
  if (photoSrc) {
    const photo = element('img', 'photo');
    photo.src = photoSrc;
    photo.alt = `Photo of ${content.name}`;
    photo.width = 512;
    photo.height = 512;
    intro.append(photo);
  }
  intro.append(element('h1', 'name', content.name));
  if (content.bio) intro.append(element('p', 'bio', content.bio));

  const sections = element('div', 'sections');
  sections.append(...content.sections.map(sectionBlock).filter(Boolean));
  sheet.append(intro, sections);
  root.replaceChildren(sheet);
}
