// The Docs section: the files in docs/ are read at BUILD time (Vite's "?raw"
// imports turn each file into a string inside the bundle). So they work
// offline, and every push to main rebuilds the page with the latest docs.
import { marked } from 'marked';
import design from '../../docs/DESIGN.md?raw';
import plan from '../../docs/PLAN.md?raw';
import log from '../../docs/LOG.md?raw';
import decisions from '../../docs/DECISIONS.md?raw';
import learning from '../../docs/LEARNING.md?raw';

const TABS = [
  { id: 'plan', file: 'PLAN.md', label: 'Plan', text: plan },
  { id: 'log', file: 'LOG.md', label: 'Log', text: log },
  { id: 'learning', file: 'LEARNING.md', label: 'Learning', text: learning },
  { id: 'design', file: 'DESIGN.md', label: 'Design', text: design },
  { id: 'decisions', file: 'DECISIONS.md', label: 'Decisions', text: decisions },
];

export function setupDocs(tabsBox: HTMLElement, body: HTMLElement) {
  let current = 'plan';
  const show = (id: string, scroll = false) => {
    current = id;
    const tab = TABS.find((t) => t.id === id)!;
    // The docs are our own files from the repo, so their HTML (e.g. <details>) is allowed.
    body.innerHTML = marked.parse(tab.text, { gfm: true, async: false }) as string;
    // Wide tables scroll sideways instead of widening the phone screen.
    body.querySelectorAll('table').forEach((t) => {
      const wrap = document.createElement('div');
      wrap.className = 'doc-scroll';
      t.replaceWith(wrap);
      wrap.append(t);
    });
    for (const b of tabsBox.querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.id === id));
    if (scroll) tabsBox.scrollIntoView({ block: 'start' });
  };
  tabsBox.replaceChildren(...TABS.map((t) => {
    const b = document.createElement('button');
    b.textContent = t.label;
    b.dataset.id = t.id;
    b.setAttribute('role', 'tab');
    b.onclick = () => show(t.id);
    return b;
  }));
  // A link to another doc (e.g. "DECISIONS.md") switches tab; other links open in a new tab.
  body.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a) return;
    const href = a.getAttribute('href') ?? '';
    const tab = TABS.find((t) => href.replace(/^(\.\/|docs\/)/, '') === t.file);
    if (tab) { e.preventDefault(); show(tab.id, true); }
    else if (/^https?:/.test(href)) a.target = '_blank';
  });
  show(current);
}
