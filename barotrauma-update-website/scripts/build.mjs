import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { docsArchive, openingTypes, releaseDate, resourceStates, topicGroups, topics } from './catalog.mjs';
import {
  count, diagramDialog, escape, figures, icon, localizedText, logUrl, page, prepareDocument, renderPassage, sourceLinks, textOf, toolbar, topicUrl,
} from './render.mjs';
import { readingSection } from './reading.mjs';
import { referenceReading } from './reference-reading.mjs';
import { overviewCopy } from './overview.mjs';
import { campaignCopy } from './campaign.mjs';
import { farmingCopy } from './farming.mjs';
import { powerReading } from './power-reading.mjs';
import { reactorControlsNotes } from './reactor-sequence.mjs';
import { technicalReading } from './technical-reading.mjs';
import { guideVisuals } from './guide-visuals.mjs';
import { mechanicsVisuals } from './mechanics.mjs';
import { screenshotAssets, screenshotSections } from './screens.mjs';
import { plainLogEntries } from './plain-log.mjs';
import { highlights, sectionVisuals, topicVisuals } from './visuals.mjs';

const siteDir = fileURLToPath(new URL('../', import.meta.url));
const docsDir = fileURLToPath(new URL('../../docs/barotrauma-1.15.33.2/', import.meta.url));
const readJson = async (file) => JSON.parse(await readFile(join(docsDir, 'data', file), 'utf8'));
const [release, log, gameplay, resources, stackData, placementData] = await Promise.all([
  readJson('index.json'), readJson('changelog.json'), readJson('gameplay-values.json'),
  readJson('resources.json'), readJson('exterior-medicinal-stacks.json'), readJson('exterior-medicinal-growing.json'),
]);

function requireCoverage(condition, message) {
  if (!condition) throw new Error(message);
}

const documents = new Map(await Promise.all(topics.map(async (topic) => [
  topic.key, prepareDocument(await readFile(join(docsDir, topic.file), 'utf8')),
])));
const byFile = new Map(topics.map((topic) => [topic.file, topic]));
const docsFiles = (await readdir(docsDir)).filter((name) => name.endsWith('.md'));
requireCoverage(docsFiles.length === topics.length && docsFiles.every((name) => byFile.has(name)), '每份更新 Markdown 都需要专题入口。');
requireCoverage(log.entries.length === release.changelogEntryCount && log.entries.length === log.entryCount, '更新日志计数不一致。');
requireCoverage(log.entries.length === new Set(log.entries.map(({ line }) => line)).size, '更新日志含重复原始行号。');
requireCoverage(resources.paths.length === release.resourceChangeCount, '资源变更计数不一致。');
for (const state of Object.keys(resourceStates)) {
  requireCoverage(resources.paths.filter((row) => row.state === state).length === resources.counts[state], `资源状态计数不一致 ${state}`);
}

const topicCounts = new Map();
for (const entry of log.entries) {
  const topic = byFile.get(entry.readingTopic.file);
  requireCoverage(topic?.chart, `日志 L${entry.line} 缺少专题。`);
  topicCounts.set(topic.key, (topicCounts.get(topic.key) ?? 0) + 1);
}
const topicByKey = new Map(topics.map((topic) => [topic.key, topic]));
const directoryKeys = topicGroups.flatMap(({ keys }) => keys);
requireCoverage(directoryKeys.length === topics.length && topics.every(({ key }) => directoryKeys.includes(key)), '专题目录必须覆盖所有页面。');

const values = new Map(gameplay.entries.map((entry) => [entry.id, entry]));
const cropRecords = gameplay.entries.filter((entry) => entry.id.startsWith('plant_') && entry.new?.waterPercent);
const crops = { records: cropRecords, oldCount: cropRecords.filter((record) => record.old.growable !== false).length };

const galleryDoc = documents.get('vessels');
const exposedArea = new Map(placementData.submarines.map((ship) => [ship.id, ship.isolation.exposedAreaPercent]));
const pngByFilename = new Map(stackData.submarines.map((ship) => [basename(ship.reference.annotatedPreview), ship]));
const shipSections = await Promise.all(galleryDoc.sections.map(async (section, index) => {
  const end = galleryDoc.sections[index + 1]?.index ?? galleryDoc.tokens.length;
  const tokens = galleryDoc.tokens.slice(section.index, end);
  const ships = [];
  for (const [tokenIndex, token] of tokens.entries()) {
    if (token.type !== 'heading_open' || token.tag !== 'h3') continue;
    const image = tokens[tokenIndex + 4]?.children?.find((child) => child.type === 'image');
    requireCoverage(image, `潜艇小节没有标注图 ${token.attrGet('id')}`);
    const relativeImage = image.attrGet('src');
    const filename = basename(relativeImage);
    const ship = pngByFilename.get(filename);
    requireCoverage(ship, `潜艇标注图没有配套数据 ${filename}`);
    requireCoverage(exposedArea.has(ship.id), `缺少选址进水数据 ${ship.id}`);
    const png = await readFile(join(docsDir, relativeImage));
    ships.push({
      anchor: token.attrGet('id'), localizedName: ship.localizedName, originalName: ship.originalName,
      group: ship.reference.sharedOpening.type, exposedAreaPercent: exposedArea.get(ship.id), marked: ship.markedNozzle.countIncludingReferenceBox,
      maximum: ship.adjustedNozzleLargestVerifiedGroup.countIncludingReferenceBox, filename,
      caption: image.content, width: png.readUInt32BE(16), height: png.readUInt32BE(20),
    });
  }
  return { ...section, ships };
}));
const ships = shipSections.flatMap((section) => section.ships);
requireCoverage(ships.length === stackData.submarines.length && new Set(ships.map(({ filename }) => filename)).size === ships.length,
  '潜艇预览图与选址数据必须一一对应。');
const model = { crops, resources, ships, topicCounts, values };

function home() {
  const title = '潜渊症 · 免费伙伴更新';
  const content = `<section class="hero" aria-labelledby="hero-title">
    <div class="container hero-inner">
      <h1 id="hero-title">潜渊症 <span>免费伙伴更新</span></h1>
      <p class="hero-version"><span>${release.targetVersion}</span><span aria-hidden="true">·</span><time datetime="${releaseDate}">${releaseDate}</time></p>
      <p class="hero-description">加工设备换装、作物养护与四个新义肢槽。</p>
      <div class="hero-actions">
        <a class="button primary" href="${logUrl()}">阅读完整更新</a>
        <a class="button secondary" href="#guide-directory">按玩法查阅</a>
      </div>
    </div>
  </section>
  <div class="container home-main">
    ${figures([
      { label: '日志条目', value: release.changelogEntryCount, href: logUrl() },
      { label: '变更资源文件', value: release.resourceChangeCount, href: `${topicUrl('sources')}#resource-index` },
      { label: '潜艇选址图', value: ships.length, href: topicUrl('vessels') },
    ])}
    <section class="home-section" aria-labelledby="browse-topics">
      <h2 class="section-title" id="browse-topics">游戏画面与参数</h2>
      <div class="scene-links">${[
        ['farming', '新版植物参数', 'tobacco-mature', '十种作物的养护参数', '适宜水位、肥量与光照范围'],
        ['campaign', '遭遇艇与原版船只', 'mule', '一阶运输艇矿骡', '艇内布局、基价与任务货舱容量'],
        ['equipment', '大型容器在船内改分类', 'container-button', '柜体分类', '分类入口、多人权限与补给去向'],
      ].map(([key, id, image, label, sub]) => `<a href="${topicUrl(key)}#${encodeURIComponent(id)}"><div class="scene-photo scene-${image}"><img src="assets/screens/${image}.webp" alt="" loading="lazy"></div><div class="scene-caption"><strong>${label}</strong><span>${sub}</span>${icon('arrow')}</div></a>`).join('')}</div>
    </section>
    <section class="home-section" aria-labelledby="guide-directory">
      <h2 class="section-title" id="guide-directory">按玩法查阅</h2>
      <div class="guide-directory">${topicGroups.map(({ name, keys }) => `<section><h3>${escape(name)}</h3><ul>${keys.map((key) => {
        const topic = topicByKey.get(key);
        return `<li><a href="${topicUrl(key)}">${escape(topic.name)}</a></li>`;
      }).join('')}</ul></section>`).join('')}</div>
    </section>
    <section class="home-section" aria-labelledby="overview-heading">
      <h2 class="section-title" id="overview-heading">价格变动</h2>
      ${highlights(model)}
    </section>
  </div>`;
  return page({ title, description: '潜渊症 1.15.33.2 免费伙伴更新的中文日志、玩法变化与原版参数对照。', active: 'home', content, hero: true });
}

function changelog() {
  const entries = plainLogEntries(log.entries);
  requireCoverage(entries.length === log.entries.length && entries.every(({ line, text }, index) =>
    line === log.entries[index].line && text?.trim()), '完整更新译文与原始日志的行序或数量不匹配。');
  return page({ title: '完整更新 · 潜渊症更新档案', description: '免费伙伴更新的全部中文译文，按原日志顺序排列。', active: 'log', content: `
    <article class="container plain-log" aria-labelledby="log-heading">
      <header><h1 id="log-heading">完整更新</h1>
        <p>${releaseDate} · 本机版本 v${release.targetVersion} · ${count(entries.length)} 条</p></header>
      <ul>${entries.map(({ line, text }) => `<li id="L${line}">${escape(text)}</li>`).join('')}</ul>
    </article>` });
}

function topicNavigation(current, base) {
  const groups = topicGroups.map(({ name, keys }) => `<div class="menu-group"><p>${escape(name)}</p><ul>${keys.map((key) =>
    `<li><a href="${topicUrl(key, base)}"${key === current ? ' aria-current="page"' : ''}>${escape(topicByKey.get(key).name)}</a></li>`
  ).join('')}</ul></div>`).join('');
  return `<aside class="topic-sidebar">
    <nav aria-label="玩法图解目录" class="topic-menu desktop-menu">${groups}</nav>
    <details class="topic-menu mobile-menu"><summary>切换图解${icon('chevron')}</summary><nav aria-label="玩法图解目录">${groups}</nav></details>
  </aside>`;
}

function readingNotes(label, html, tableFor) {
  return html.trim() ? `<details class="reading-notes"${tableFor ? ` id="table-${escape(tableFor)}"` : ''}><summary>${escape(label)}${icon('chevron')}</summary><div class="reading-body">${html}</div></details>` : '';
}

function documentLinks(tokens) {
  const links = new Map();
  for (const token of tokens) {
    const children = token.children ?? [];
    for (const [i, child] of children.entries()) {
      if (child.type !== 'link_open') continue;
      const href = child.attrGet('href');
      const end = children.findIndex((item, j) => j > i && item.type === 'link_close');
      links.set(href, localizedText(textOf(children.slice(i + 1, end))));
    }
  }
  return Array.from(links, ([href, label]) => ({ href, label }));
}

function chapterCredit(title, links, base, note = '') {
  return links.length ? `<details class="citations"><summary>${escape(title)}${icon('chevron')}</summary>${note ? `<p>${escape(note)}</p>` : ''}${sourceLinks(links, base)}</details>` : '';
}

function chapterIntro(topic, tokens, base, credits) {
  if (!tokens.length || topic.key === 'wiki') return '';
  const title = { sites: '原箱选址与 18,870 次产出检查', vessels: '图例、坐标原点与采收范围', sources: '版本记录' }[topic.key];
  if (title) {
    const { body, sources } = renderPassage(tokens, base, `intro-${topic.key}`, title, { returnTo: 'main' });
    credits.push(sources);
    return topic.key === 'sources' ? body : readingNotes(title, body);
  }
  const labels = { overview: '公告、原版清单与日志', circuits: '原版设备数据', power: '船载设备与船体数据',
    farming: '种植资源与版本依据', modding: '程序差异与相关专题', harbor: '扩展包清单、公告与术语来源',
    equipment: '设备换装与容器分类的版本依据' };
  const terminology = topic.key === 'harbor'
    ? 'Link Tool、Store Keeper 等扩展包专名暂用官方英文。本次对照的本体简中资源中尚未核实这些词条的译名。' : '';
  credits.push(chapterCredit(labels[topic.key] ?? '版本依据', documentLinks(tokens).filter(({ href }) => !href.startsWith('#')), base, terminology));
  return '';
}

function sectionIllustration(html, level) {
  if (!html) return '';
  const first = html.match(/<h([2-6])\b/);
  if (!first) return html;
  const offset = level + 1 - Number(first[1]);
  return html.replace(/(<\/?)h([2-6])(?=[\s>])/g, (_, open, n) =>
    `${open}h${Math.min(6, Number(n) + offset)}`);
}

function sectionReading(topic, label, base, tokens) {
  if (topic === 'farming') return { body: farmingCopy(label, tokens, model.crops) };
  if (topic === 'power') {
    if (label === '帧内顺序') return { body: reactorControlsNotes() };
    const reading = powerReading(label, base, model);
    if (reading) return reading;
  }
  if (topic === 'overview') return { body: overviewCopy(label) };
  if (topic === 'campaign') return { body: campaignCopy(label) };
  return technicalReading(topic, label) ?? referenceReading(topic, label, base) ?? {};
}

function renderSections(topic, doc, base, screenshots, credits) {
  const existing = sectionVisuals(topic.key, model, base);
  const authored = guideVisuals(topic.key, model, base);
  const mechanisms = mechanicsVisuals(topic.key, model, base);
  const ids = new Set(doc.headings.map(({ id }) => id));
  const labels = new Set(doc.headings.map(({ label }) => label));
  for (const id of [...Object.keys(existing), ...Object.keys(mechanisms), ...Object.keys(screenshots)]) {
    requireCoverage(ids.has(id), `${topic.key} 图解对应的小节不存在：${id}`);
  }
  for (const label of Object.keys(authored)) requireCoverage(labels.has(label), `${topic.key} 图解没有对应标题：${label}`);

  const sections = doc.sections.map((section, index) => {
    const end = doc.sections[index + 1]?.index ?? doc.tokens.length;
    const tokens = doc.tokens.slice(section.index, end);
    const headings = tokens.flatMap((token, i) => token.type === 'heading_open' ? [i] : []);
    const chunks = headings.map((start, n) => {
      const heading = tokens[start];
      const id = heading.attrGet('id');
      const label = textOf(tokens[start + 1].children);
      const { title, supplement } = readingSection(localizedText(label));
      const headingHtml = `<${heading.tag} id="${escape(id)}">${escape(title)}</${heading.tag}>`;
      const body = tokens.slice(start + 3, headings[n + 1] ?? tokens.length);
      if (topic.key === 'wiki') return headingHtml + `<div class="reference-links">${documentLinks(body).map(({ label, href }) => `<a href="${escape(href)}">${escape(label)}</a>`).join('')}</div>`;
      if (topic.key === 'sources' && label === '更新说明') {
        credits.push(chapterCredit('逐艇选址数据与叠箱坐标', documentLinks(body).filter(({ href }) => href.startsWith('data/')), base));
        return headingHtml + chapterIntro(topic, doc.tokens.slice(0, section.index), base, credits) +
          `<p><a href="${logUrl(base)}">完整更新 · ${log.entries.length} 条中文译文</a> · <a href="${base}index.html#guide-directory">按玩法查阅专题</a></p>`;
      }
      const { body: copy, detail: appendix } = sectionReading(topic.key, label, base, body);
      const illustrations = [authored[label], mechanisms[id], existing[id], screenshots[id]]
        .map(html => sectionIllustration(html, Number(heading.tag.slice(1)))).join('');
      const detail = appendix ?? (copy === undefined && illustrations ? supplement : undefined);
      const passage = renderPassage(body, base, id, title, { allLinks: copy !== undefined && !detail ? documentLinks(body) : [] });
      credits.push(passage.sources);
      const text = copy === undefined ? (detail ? '' : passage.body) : sectionIllustration(copy, Number(heading.tag.slice(1)));
      const notes = detail ? readingNotes(detail, passage.body, passage.body.includes('<table>') ? id : undefined) : '';
      return headingHtml + (topic.key === 'overview' ? text + illustrations : illustrations + text) + notes;
    });
    return `<section class="document-section">${chunks.join('')}</section>`;
  }).join('');
  return sections;
}

function vesselGallery(base) {
  return `<section class="gallery" data-filter-list aria-label="潜艇预览图">
    ${toolbar({
      placeholder: '搜索潜艇', label: '按潜艇中英文名搜索', groupLabel: '按开口类型筛选',
      groups: [['', '全部潜艇'], ...Object.entries(openingTypes)], param: 'opening', unit: '艘潜艇',
    })}
    <p class="gallery-result" role="status" data-result hidden>${count(ships.length)} 艘潜艇</p>
    <p class="empty-state" data-empty hidden>没有匹配的潜艇。可用中文艇名或英文原名搜索。</p>
    ${shipSections.map(({ id, label, ships: group }) => `<section class="gallery-section" data-filter-group>
      <h2 id="${escape(id)}">${escape(label)}</h2>
      <div class="vessel-gallery">
        ${group.map((ship) => {
          const url = `${base}assets/vessels/${ship.filename}`;
          return `<article class="vessel-card" id="${escape(ship.anchor)}" data-item data-category="${ship.group}" data-search="${escape(ship.originalName)}">
            <div class="vessel-info"><div><h3>${escape(ship.localizedName)}</h3><p>${escape(ship.originalName)}</p></div><strong>已验证 ${count(ship.maximum)} 箱</strong></div>
            <a class="vessel-link" href="${url}" data-diagram-link data-caption="${escape(ship.caption)}" aria-label="放大查看${escape(ship.localizedName)}标注图">
              <span class="vessel-image"><img src="${url}" width="${ship.width}" height="${ship.height}" loading="lazy" decoding="async" alt="${escape(ship.caption)}"></span>
              <span class="view-diagram">${icon('expand')} 查看完整图</span>
            </a>
          </article>`;
        }).join('')}
      </div>
    </section>`).join('')}
  </section>`;
}

function resourceIndex() {
  return `<section class="document-section resource-index" id="resource-index" data-filter-list>
    <h2>资源文件索引</h2>
    ${toolbar({
      placeholder: '搜索文件路径', label: '搜索有变化的原版文件',
      groupLabel: '按变更状态筛选', groups: [['', '全部状态'], ...Object.entries(resourceStates)], param: 'state', unit: '个文件',
    })}
    <p class="gallery-result" role="status" data-result>${count(resources.paths.length)} 个文件</p>
    <p class="empty-state" data-empty hidden>没有匹配的资源文件。</p>
    ${Object.entries(resourceStates).map(([state, label]) => `<details class="resource-section" id="resource-index-${state}" data-filter-group>
      <summary>${label}文件 <span>${count(resources.counts[state])}</span>${icon('chevron')}</summary>
      <div class="table-scroll" role="region" aria-label="${label}文件列表，可横向滚动" tabindex="0"><table>
        <thead><tr><th scope="col">原版资源路径</th><th scope="col">逐字段数据</th></tr></thead>
        <tbody>${resources.paths.filter((row) => row.state === state).map((row) => `<tr data-item data-category="${state}">
          <td><code>${escape(row.path)}</code></td>
          <td>${row.dataFile ? `<a href="${docsArchive}/data/${encodeURIComponent(row.dataFile)}">${escape(row.dataFile)}</a>` : '—'}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </details>`).join('')}
  </section>`;
}

function topicPage(topic) {
  const base = '../';
  const doc = documents.get(topic.key);
  const title = topic.name;
  const isGallery = topic.key === 'vessels';
  const screenshots = screenshotSections(topic.key, base);
  const hasScreenshots = Object.keys(screenshots).length > 0;
  const diagrams = isGallery || topic.key === 'sites' || hasScreenshots;
  const visual = sectionIllustration(topicVisuals(topic.key, model, base), 1);
  const credits = [];
  const intro = doc.tokens.slice(0, doc.sections[0]?.index ?? doc.tokens.length);
  const lead = topic.key === 'sources' ? '' : chapterIntro(topic, intro, base, credits);
  const body = lead + (isGallery ? vesselGallery(base) : renderSections(topic, doc, base, screenshots, credits));
  const sources = credits.filter(Boolean).join('');
  const index = doc.headings.flatMap(({ id, label, level }) => {
    const entry = readingSection(localizedText(label));
    return level === 2 || entry.shortcut ? [{ id, title: entry.indexTitle }] : [];
  });
  if (topic.key === 'sources') index.push({ id: 'resource-index', title: '变更文件索引' });
  if (sources) index.push({ id: 'page-sources', title: '出处' });
  const inPage = !isGallery && index.length > 1
    ? `<nav class="section-index" aria-label="本页索引"><strong>本页索引</strong><ul>${index.map(({ id, title }) =>
      `<li><a href="#${encodeURIComponent(id)}">${escape(title)}</a></li>`).join('')}</ul></nav>` : '';
  const more = {
    sites: `<a class="text-link" href="${topicUrl('vessels', base)}">查看 ${ships.length} 艘艇的标注图 ${icon('arrow')}</a>`,
    vessels: `<a class="text-link" href="${topicUrl('sites', base)}">选址与共喷容量 ${icon('arrow')}</a>`,
  }[topic.key] ?? '';
  return page({ title: `${title} · 潜渊症更新档案`, description: topic.blurb, active: 'topics', base, topicKey: topic.key, screenshots: hasScreenshots, guideCharts: ['campaign', 'combat', 'harbor'].includes(topic.key), itemTables: ['combat', 'power'].includes(topic.key), mechanics: ['circuits', 'farming', 'power'].includes(topic.key), content: `
  <div class="container topic-layout">
    ${topicNavigation(topic.key, base)}
    <article class="topic-content${isGallery ? ' gallery-page' : ''}">
      <header class="topic-heading"><h1>${escape(title)}</h1><p>${escape(topic.blurb)}</p>${more}</header>
      ${inPage}
      ${visual}
      <div class="document">${body}${topic.key === 'sources' ? resourceIndex() : ''}
        ${sources ? `<details class="page-sources" id="page-sources"><summary>本页出处${icon('chevron')}</summary>${sources}</details>` : ''}</div>
    </article>
  </div>
  ${diagrams ? diagramDialog() : ''}` });
}

const pages = new Map([
  ['index.html', home()],
  ['changelog.html', changelog()],
  ...topics.map((topic) => [`topics/${topic.key}.html`, topicPage(topic)]),
]);

// Catch stale chapter links and missing images before writing the static pages.
const pageOrigin = 'https://site.test/';
const ids = new Map(Array.from(pages, ([file, html]) => [file, new Set(Array.from(html.matchAll(/\sid="([^"]+)"/g), (match) => match[1]))]));
const assets = new Set((await readdir(join(siteDir, 'assets'), { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile()).map((entry) => relative(siteDir, join(entry.parentPath, entry.name)).split(sep).join('/')));
const illustratedPages = [...pages].filter(([path]) => path.startsWith('topics/')).map(([, html]) => html).join('');
for (const file of screenshotAssets) {
  requireCoverage(assets.has(file) && illustratedPages.includes(`src="../${file}"`), `截图缺失或未编入专题 ${file}`);
}

for (const { filename } of ships) assets.add(`assets/vessels/${filename}`);
for (const [file, html] of pages) {
  requireCoverage(ids.get(file).size === Array.from(html.matchAll(/\sid="([^"]+)"/g)).length, `${file} 含重复锚点`);
  for (const [, href] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const url = new URL(href, pageOrigin + file);
    if (url.origin !== new URL(pageOrigin).origin) continue;
    const path = decodeURIComponent(url.pathname.slice(1));
    requireCoverage(pages.has(path) || assets.has(path), `${file} 包含未知本地链接 ${href}`);
    if (url.hash && pages.has(path)) {
      requireCoverage(ids.get(path).has(decodeURIComponent(url.hash.slice(1))), `${file} 包含无效的小节链接 ${href}`);
    }
  }
}

await Promise.all([mkdir(join(siteDir, 'topics'), { recursive: true }), mkdir(join(siteDir, 'assets', 'vessels'), { recursive: true })]);
await Promise.all([
  ...Array.from(pages, ([file, html]) => writeFile(join(siteDir, file), html)),
  ...ships.map(({ filename }) => copyFile(join(docsDir, 'images', 'exterior-medicinal-growing', filename), join(siteDir, 'assets', 'vessels', filename))),
]);
console.log(`已生成 ${pages.size} 个静态页面，覆盖 ${log.entries.length} 条日志、${resources.paths.length} 个变更资源文件、${screenshotAssets.length} 张实机截图和 ${ships.length} 张潜艇标注图。`);
