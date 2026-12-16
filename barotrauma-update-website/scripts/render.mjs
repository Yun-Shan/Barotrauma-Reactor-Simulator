import GithubSlugger from 'github-slugger';
import MarkdownIt from 'markdown-it';
import { afflictionFilters, afflictionForTerm, afflictionLabel } from './afflictions.mjs';
import { docsArchive, harborAnnouncement, hotfixDirectory, previewDirectory, steamAnnouncement, topics } from './catalog.mjs';

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = (value) => String(value).replace(/[&<>"']/g, (character) => entities[character]);
export const count = (value) => value.toLocaleString('en-US');
export const topicUrl = (key, base = './') => `${base}topics/${key}.html`;
export const logUrl = (base = './') => `${base}changelog.html`;
const topicByFile = new Map(topics.map((topic) => [topic.file, topic]));

const icons = {
  sonar: '<path d="M2 14a10 10 0 1 1 20 0M6 14a6 6 0 1 1 12 0M9 19a7 7 0 0 0 6 0"/><circle cx="12" cy="14" r="1.7" fill="currentColor" stroke="none"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
};

export function icon(name, className = '') {
  return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

export function page({ title, description, active, content, base = './', topicKey, hero = false, screenshots = false, mechanics = false, guideCharts = false, itemTables = false }) {
  const referenceAsset = { power: 'reactor-sequence', farming: 'farming-reference' }[topicKey];
  const nav = [
    ['home', `${base}index.html`, '概览'],
    ['topics', topicUrl('overview', base), '玩法图解'],
    ['log', logUrl(base), '完整更新'],
  ].map(([key, href, label]) => `<a href="${href}"${key === active ? ' aria-current="page"' : ''}>${label}</a>`).join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <meta name="theme-color" content="#08171e">
  <title>${escape(title)}</title>
  <link rel="icon" href="${base}assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${base}assets/site.css">
  ${itemTables ? `<link rel="stylesheet" href="${base}assets/item-tables.css">` : ''}
  ${guideCharts ? `<link rel="stylesheet" href="${base}assets/guide-charts.css">` : ''}
  ${screenshots ? `<link rel="stylesheet" href="${base}assets/screens.css">` : ''}
  ${mechanics ? `<link rel="stylesheet" href="${base}assets/mechanics.css"><script src="${base}assets/mechanics.js" defer></script>` : ''}${referenceAsset ? `\n  <link rel="stylesheet" href="${base}assets/${referenceAsset}.css"><script src="${base}assets/${referenceAsset}.js" defer></script>` : ''}
  ${hero ? `<link rel="preload" href="${base}assets/under-ice.jpg" as="image">` : ''}
  <script src="${base}assets/site.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#main">跳到主要内容</a>${afflictionFilters(content)}
  <header class="site-header">
    <div class="container masthead">
      <a class="brand" href="${base}index.html">${icon('sonar')}<span>潜渊症 · 更新档案</span></a>
      <nav class="site-nav" aria-label="网站导航">${nav}</nav>
    </div>
  </header>
  <main id="main" tabindex="-1">${content}</main>
  <footer class="site-footer">
    <div class="container footer-inner">
      <span>${icon('sonar')} 潜渊症 · 更新档案</span>
      <nav aria-label="资料链接">
        <a href="${topicUrl('sources', base)}">版本、来源与数据</a>
        <a href="${steamAnnouncement}">免费伙伴更新公告</a>
        <a href="${harborAnnouncement}">扩展包发售公告</a>
      </nav>
    </div>
  </footer>
</body>
</html>
`;
}

function linkTarget(href, base) {
  const normalized = decodeURI(href).replace(/^(?:\.\.?\/)+/, '');
  if (/^(?:content-(?:new|old)\/|[A-Z]:\/)/i.test(normalized)) {
    return { path: normalized };
  }
  const [file, anchor] = normalized.split('#');
  if (file.startsWith(`${previewDirectory}/`)) {
    const name = file.slice(previewDirectory.length + 1);
    if (name === '01-完整日志.md') return { href: `${logUrl(base)}#hotfix2-${encodeURIComponent(anchor || 'log')}` };
    if (name.startsWith('data/')) return { href: `${base}assets/data/hotfix2/${name.slice(5)}` };
  }
  const hotfixPath = `${hotfixDirectory}/`;
  const hotfixFile = file.startsWith(hotfixPath) ? file.slice(hotfixPath.length) : '';
  if (file === '01-完整日志.md' || hotfixFile === '01-完整日志.md') {
    return { href: logUrl(base) + (anchor ? `#hotfix-${encodeURIComponent(anchor)}` : '#hotfix-log') };
  }
  if (hotfixFile.startsWith('data/')) return { href: `${base}assets/data/hotfix/${hotfixFile.slice('data/'.length)}` };
  const topic = topicByFile.get(`../${file}`) ?? topicByFile.get(file.replace(/^barotrauma-1\.15\.33\.2\//, ''));
  if (topic) return { href: topicUrl(topic.key, base) + (anchor ? `#${encodeURIComponent(anchor)}` : '') };
  if (file.startsWith('data/')) return { href: `${docsArchive}/${href}` };
  return { href };
}

function linkOpen(target, label = '') {
  if (target.path) {
    return `<span class="evidence-path" title="${escape(target.path)}"${label ? ` aria-label="${escape(`${label}（本地证据 ${target.path}）`)}"` : ''}>`;
  }
  return `<a href="${escape(target.href)}"${target.diagram ? ' data-diagram-link' : ''}>`;
}

export function sourceLinks(links, base) {
  return `<ul class="source-items">${links.map(({ label, href }) => {
    const target = linkTarget(href, base);
    const caption = label === '完整更新' && href.endsWith('01-完整更新.md') ? '玩法速览' : localizedText(label);
    return `<li>${linkOpen(target, caption)}${escape(caption)}${target.path ? `</span><code>${escape(target.path)}</code>` : '</a>'}</li>`;
  }).join('')}</ul>`;
}

export function textOf(tokens) {
  return tokens.map((token) => {
    if (['text', 'code_inline', 'html_inline'].includes(token.type)) return token.content;
    if (token.type === 'softbreak' || token.type === 'hardbreak') return ' ';
    return token.children ? textOf(token.children) : '';
  }).join('');
}

// With a page base, render identified game terms for the illustrated topic pages.
// Headings, source captions and navigation use the same translations as plain text.
export function localizedText(text, base) {
  const asHtml = base !== undefined;
  const literal = asHtml ? escape : String;
  const parts = [];
  let cursor = 0;
  for (const match of text.matchAll(/「([^」]+)」\(([A-Za-z][^()]*)\)/g)) {
    const [full, term, english] = match;
    const [old, updated] = term.split('/');
    const id = asHtml && afflictionForTerm(english);
    const current = updated ?? old;
    parts.push(literal(text.slice(cursor, match.index)), id
      ? `${afflictionLabel(id, base)} (${escape(english)})`
      : literal(asHtml ? `「${current}」(${english})` : updated ? `${old}(${updated})` : old));
    cursor = match.index + full.length;
  }
  return parts.join('') + literal(text.slice(cursor));
}

const markdown = new MarkdownIt({ html: false });
markdown.renderer.rules.text = (tokens, index, options, env) => {
  const token = tokens[index];
  const previous = tokens[index - 1];
  if (token.content === '完整更新' && previous?.type === 'link_open' && previous.attrGet('href').endsWith('01-完整更新.md')) return '玩法速览';
  return localizedText(token.content, env.base);
};
markdown.renderer.rules.link_open = (tokens, index, options, env) => {
  const href = tokens[index].attrGet('href');
  const target = linkTarget(href, env.base);
  const end = tokens.findIndex((token, next) => next > index && token.type === 'link_close');
  tokens[end].meta = { path: target.path };
  const label = textOf(tokens.slice(index + 1, end));
  return linkOpen(target, label);
};
markdown.renderer.rules.link_close = (tokens, index) => tokens[index].meta?.path ? '</span>' : '</a>';
markdown.renderer.rules.table_open = () => '<div class="table-scroll" role="region" aria-label="数据表，可横向滚动" tabindex="0"><table>';
markdown.renderer.rules.table_close = () => '</table></div>\n';
markdown.renderer.rules.th_open = (tokens, index, options, env, renderer) => {
  tokens[index].attrSet('scope', 'col');
  return renderer.renderToken(tokens, index, options);
};
markdown.renderer.rules.image = (tokens, index, options, env) => {
  const token = tokens[index];
  const url = linkTarget(token.attrGet('src'), env.base).href;
  return `<img src="${escape(url)}" alt="${escape(textOf(token.children))}" loading="lazy" decoding="async">`;
};

function trailingLinks(children) {
  const links = [];
  let cursor = children.length - 1;
  let start = cursor + 1;
  while (children[cursor]?.type === 'link_close') {
    const end = cursor;
    while (cursor >= 0 && children[cursor].type !== 'link_open') cursor--;
    if (cursor < 0) return null;
    links.unshift({
      label: textOf(children.slice(cursor + 1, end)),
      href: children[cursor].attrGet('href'),
    });
    start = cursor;
    const separator = children[cursor - 1];
    if (separator?.type !== 'text' || !/^\s*·\s*$/.test(separator.content)) break;
    cursor -= 2;
  }
  const isEvidence = ({ href }) => /^(?:https?:|(?:\.\.?\/)*content-(?:new|old)\/|[A-Z]:\/|data\/)/i.test(href) ||
    href.startsWith(`../${hotfixDirectory}/data/`) || href.startsWith(`../${previewDirectory}/data/`);
  if (!links.some(isEvidence)) return null;
  if (links.some(link => !isEvidence(link) && !/\.md(?:#|$)/i.test(link.href))) return null;
  if (start && !/\s$/.test(children[start - 1].content)) return null;
  return { start, links };
}

export function prepareDocument(source) {
  const tokens = markdown.parse(source, {});
  const slugger = new GithubSlugger();
  const headings = [];
  const sections = [];
  let title = '';
  let start = 0;
  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'heading_open') continue;
    const label = textOf(tokens[index + 1].children);
    if (token.tag === 'h1' && !title) {
      title = label;
      start = index + 3;
      continue;
    }
    const anchorLabel = label === '回收线、导线渲染与「电路盒」(Circuit Box)'
      ? '回收线、导线渲染与「配电箱」(Circuit Box)' : label;
    const id = slugger.slug(anchorLabel);
    token.attrSet('id', id);
    const level = Number(token.tag.slice(1));
    headings.push({ id, label, level });
    if (level === 2) sections.push({ index: index - start, id, label });
  }
  return { title, headings, sections, tokens: tokens.slice(start) };
}

markdown.renderer.rules.citation_ref = (tokens, index) => {
  const { id, number, title } = tokens[index].meta;
  return `<sup class="citation-ref"><a href="#${encodeURIComponent(id)}" aria-label="${escape(title)}，出处 ${number}">[${number}]</a></sup>`;
};

export function renderPassage(tokens, base, sectionId, title, { allLinks = [], returnTo = sectionId } = {}) {
  const output = [];
  const citations = [];
  const cited = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const inline = tokens[i + 1];
    const refs = token.type === 'paragraph_open' && inline?.type === 'inline' && trailingLinks(inline.children);
    if (!refs) { output.push(token); continue; }
    const number = citations.length + 1;
    const id = `ref-${sectionId}-${number}`;
    for (const { href } of refs.links) cited.add(href);
    citations.push(`<li id="${escape(id)}">${sourceLinks(refs.links, base)}</li>`);
    const children = inline.children.slice(0, refs.start);
    if (textOf(children).trim()) {
      children.push({ type: 'citation_ref', meta: { id, number, title } });
      output.push(token, { ...inline, children }, tokens[i + 2]);
    }
    i += 2;
  }
  const otherLinks = allLinks.filter(({ href }) => !cited.has(href));
  const sources = citations.length || otherLinks.length
    ? `<details class="citations"><summary>${escape(title)}${icon('chevron')}</summary>
       ${citations.length ? `<ol class="citation-groups">${citations.join('')}</ol>` : ''}
       ${otherLinks.length ? sourceLinks(otherLinks, base) : ''}
       <a class="source-return" href="#${encodeURIComponent(returnTo)}">返回正文</a></details>`
    : '';
  return { body: markdown.renderer.render(output, markdown.options, { base }), sources };
}

export function panel(title, content, className = '') {
  return `<section class="panel ${className}"><h3>${escape(title)}</h3>${content}</section>`;
}

export function bars(items, { maximum = Math.max(...items.map(({ value }) => value)), ticks = [], unit = '' } = {}) {
  const labelFor = (item) => item.valueText ?? `${count(item.value)}${unit}`;
  return `<div class="horizontal-chart">
    <ul class="bars">${items.map((item) => {
      const row = `<span class="bar-label">${escape(item.label)}</span><span class="bar-lane" aria-hidden="true"><span class="bar-fill ${item.color ?? ''}" style="--amount:${item.value / (maximum || 1) * 100}%"></span></span><span class="bar-value">${escape(labelFor(item))}</span>`;
      return `<li>${item.href ? `<a class="bar-row" href="${escape(item.href)}">${row}</a>` : `<div class="bar-row">${row}</div>`}</li>`;
    }).join('')}</ul>
    ${ticks.length ? `<div class="bar-axis" aria-hidden="true"><span></span><div>${ticks.map((value) => `<span>${value}</span>`).join('')}</div></div>` : ''}
  </div>`;
}

export function compare(title, items) {
  return panel(title, `<table class="comparison">
    <thead><tr><th scope="col">项目</th><th scope="col">更新前</th><th scope="col">更新后</th></tr></thead>
    <tbody>${items.map(({ label, old, current, unit = '', href }) => `<tr>
      <th scope="row">${href ? `<a href="${escape(href)}">${escape(label)}</a>` : escape(label)}</th>
      <td>${escape(typeof old === 'number' ? count(old) : (old ?? '—'))}${old == null ? '' : escape(unit)}</td>
      <td><span class="comparison-value">${icon('arrow')}${escape(typeof current === 'number' ? count(current) : current)}${escape(unit)}</span></td>
    </tr>`).join('')}</tbody>
  </table>`);
}

export function figures(items) {
  return `<dl class="figures">${items.map(({ label, value, unit = '', href }) => {
    const body = `<span class="figure-number">${escape(typeof value === 'number' ? count(value) : value)}<small>${escape(unit)}</small></span><span>${escape(label)}</span>`;
    return `<div><dt class="sr-only">${escape(label)}</dt><dd>${href ? `<a href="${escape(href)}">${body}</a>` : `<div>${body}</div>`}</dd></div>`;
  }).join('')}</dl>`;
}

export function toolbar({ placeholder, label, groupLabel, groups, param, unit }) {
  return `<div class="filter-controls" data-controls data-unit="${escape(unit)}" hidden>
    <div class="filter-toolbar" role="search">
      <label class="search-field">${icon('search')}<span class="sr-only">${escape(label)}</span><input type="search" data-query placeholder="${escape(placeholder)}" autocomplete="off"></label>
      <label class="select-field"><span class="sr-only">${escape(groupLabel)}</span><select data-group name="${escape(param)}">${groups.map(([value, name]) => `<option value="${escape(value)}">${escape(name)}</option>`).join('')}</select>${icon('chevron')}</label>
    </div>
  </div>`;
}

export function diagramDialog() {
  return `<dialog class="diagram-dialog" aria-labelledby="diagram-title">
    <div class="diagram-top">
      <strong id="diagram-title" data-diagram-title>图片预览</strong>
      <div class="diagram-actions">
        <button type="button" data-zoom aria-pressed="false">${icon('expand')} <span>原始尺寸</span></button>
        <a data-open-image target="_blank" rel="noopener">打开原图</a>
        <form method="dialog"><button type="submit" class="icon-button" aria-label="关闭图片预览">${icon('close')}</button></form>
      </div>
    </div>
    <div class="diagram-viewport" tabindex="0" role="region" aria-label="图片，可在原始尺寸下滚动"><img alt=""></div>
  </dialog>`;
}
