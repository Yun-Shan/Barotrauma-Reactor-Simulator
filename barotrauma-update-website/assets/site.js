function normalize(value) {
  return value.normalize('NFKC').toLowerCase().trim();
}

function enableFilters(root) {
  const controls = root.querySelector('[data-controls]');
  const input = controls.querySelector('[data-query]');
  const category = controls.querySelector('[data-group]');
  const result = root.querySelector('[data-result]');
  const empty = root.querySelector('[data-empty]');
  const groups = Array.from(root.querySelectorAll('[data-filter-group]'));
  const items = Array.from(root.querySelectorAll('[data-item]'), (element) => ({
    element,
    category: element.dataset.category,
    text: normalize(`${element.dataset.search ?? ''} ${element.textContent}`),
  }));

  function update() {
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    let visible = 0;
    for (const item of items) {
      const matchesCategory = !category.value || item.category === category.value;
      const matchesText = words.every((word) => item.text.includes(word));
      item.element.hidden = !matchesCategory || !matchesText;
      if (!item.element.hidden) visible++;
    }
    for (const group of groups) {
      group.hidden = !group.querySelector('[data-item]:not([hidden])');
      if (group instanceof HTMLDetailsElement) group.open = !group.hidden && Boolean(words.length || category.value);
    }
    result.textContent = `${visible.toLocaleString('zh-CN')} ${controls.dataset.unit}`;
    empty.hidden = visible > 0;
  }

  function syncUrl() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    const url = new URL(location.href);
    for (const [name, value] of [['q', input.value.trim()], [category.name, category.value]]) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    if (url.href !== location.href) history.replaceState(null, '', url);
  }

  function revealLink() {
    let id;
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    const item = document.getElementById(id);
    if (!item?.matches('[data-item]') || !root.contains(item)) return;
    if (item.hidden) {
      input.value = '';
      category.value = '';
      update();
      syncUrl();
    }
    if (item instanceof HTMLDetailsElement) item.open = true;
    item.scrollIntoView({ block: 'start' });
  }

  const params = new URLSearchParams(location.search);
  input.value = params.get('q') ?? '';
  const selected = params.get(category.name);
  if (Array.from(category.options).some((option) => option.value === selected)) category.value = selected;
  for (const [field, event] of [[input, 'input'], [category, 'change']]) {
    field.addEventListener(event, () => {
      update();
      syncUrl();
    });
  }
  controls.hidden = false;
  result.hidden = false;
  update();
  revealLink();
  window.addEventListener('hashchange', revealLink);
}

function enableDiagrams(dialog) {
  const title = dialog.querySelector('[data-diagram-title]');
  const viewport = dialog.querySelector('.diagram-viewport');
  const image = viewport.querySelector('img');
  const original = dialog.querySelector('[data-open-image]');
  const zoom = dialog.querySelector('[data-zoom]');
  const zoomLabel = zoom.querySelector('span');
  let opener = null;

  function setZoom(zoomed) {
    viewport.classList.toggle('is-zoomed', zoomed);
    zoom.setAttribute('aria-pressed', String(zoomed));
    zoomLabel.textContent = zoomed ? '适应窗口' : '原始尺寸';
    viewport.scrollTo({ top: 0, left: 0 });
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-diagram-link]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    opener = link;
    title.textContent = link.closest('figure')?.querySelector('figcaption strong')?.textContent
      || link.closest('.vessel-card')?.querySelector('h3')?.textContent
      || link.dataset.caption || link.textContent.trim() || '图片预览';
    image.alt = link.dataset.caption || link.textContent.trim();
    image.src = link.href;
    original.href = link.href;
    setZoom(false);
    dialog.showModal();
  });
  zoom.addEventListener('click', () => setZoom(zoom.getAttribute('aria-pressed') !== 'true'));
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => opener?.focus({ preventScroll: true }));
}

document.querySelectorAll('[data-filter-list]').forEach(enableFilters);
const diagramDialog = document.querySelector('dialog.diagram-dialog');
if (diagramDialog?.showModal) enableDiagrams(diagramDialog);

function revealSection() {
  let id;
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {
    return;
  }
  const target = document.getElementById(id);
  if (!target) return;
  const dataTable = document.getElementById(`table-${id}`);
  let disclosure = dataTable instanceof HTMLDetailsElement ? dataTable : target.closest('details');
  if (!disclosure) return;
  while (disclosure) {
    disclosure.open = true;
    disclosure = disclosure.parentElement?.closest('details');
  }
  target.scrollIntoView({ block: 'start' });
}
window.addEventListener('hashchange', revealSection);
revealSection();

for (const demo of document.querySelectorAll('[data-world-demo]')) {
  const range = demo.querySelector('input');
  const expiry = Number(demo.dataset.expiry);
  const limit = Number(demo.dataset.limit);
  const increment = Number(demo.dataset.increment);
  range.addEventListener('input', () => {
    const step = Number(range.value);
    demo.querySelector('[data-world-step]').textContent = step + ' 世界步';
    demo.querySelector('[data-world-mission]').textContent = step < expiry ? '还剩 ' + (expiry - step) + ' 步' : '已过期';
    demo.querySelector('[data-world-reputation]').textContent = String(Math.min(-53 + step * increment, limit)).replace('-', '−');
  });
}
