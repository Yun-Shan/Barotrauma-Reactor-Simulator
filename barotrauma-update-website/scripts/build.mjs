import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { docsArchive, gameRepository, hotfixDirectory, hotfixVersion, previewDirectory, previewVersion, releaseDate, resourceStates, topicGroups, topics } from './catalog.mjs';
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
const hotfixDataDir = fileURLToPath(new URL(`../../docs/${hotfixDirectory}/data/`, import.meta.url));
const readJson = async (dir, file) => JSON.parse(await readFile(join(dir, file), 'utf8'));
const [release, log, gameplay, resources, hotfix, hotfixLog, hotfixResources, hotfixGameplay] = await Promise.all([
  ...['index.json', 'changelog.json', 'gameplay-values.json', 'resources.json'].map(file => readJson(join(docsDir, 'data'), file)),
  ...['index.json', 'changelog.json', 'resources.json', 'gameplay-values.json'].map(file => readJson(hotfixDataDir, file)),
]);
const previewDataDir = join(docsDir, '..', previewDirectory, 'data');
const preview = await readJson(previewDataDir, 'index.json');
const previewFiles = ['index.json', ...Object.values(preview.collections)];
const [previewLog, previewResources, previewValues] = await Promise.all(
  ['changelog', 'resources', 'gameplayValues'].map(key => readJson(previewDataDir, preview.collections[key])));
const hotfixDataFiles = ['index.json', ...Object.values(hotfix.collections)];
const interimResources = await readJson(hotfixDataDir, hotfix.collections.interimResources);
const officialHotfixLog = `${gameRepository}/${hotfix.publicRepository.commit}/Barotrauma/BarotraumaShared/changelog.txt#L2-L89`;

function requireCoverage(condition, message) {
  if (!condition) throw new Error(message);
}

const documents = new Map(await Promise.all(topics.map(async (topic) => [
  topic.key, prepareDocument(await readFile(join(docsDir, topic.file), 'utf8')),
])));
const byFile = new Map(topics.map((topic) => [topic.file, topic]));
const docsFiles = (await readdir(docsDir)).filter(name => name.endsWith('.md'));
requireCoverage(docsFiles.length === topics.filter(topic => !topic.file.startsWith('../')).length && docsFiles.every(name => byFile.has(name)), '专题目录与现行文档不一致。');
requireCoverage([hotfixLog, hotfixResources, hotfixGameplay, interimResources].every(data => data.targetVersion === hotfix.targetVersion) &&
  hotfix.targetVersion === hotfixVersion && interimResources.baselineVersion === hotfix.previousBuild.version, '热修资料的版本不一致。');
requireCoverage(hotfix.changelogEntryCount === hotfixLog.entries.length &&
  hotfix.resourceChangeCount === hotfixResources.paths.length &&
  hotfix.previousBuild.resourcesChanged === interimResources.paths.length, '热修日志或资源索引计数不一致。');
requireCoverage(hotfixLog.entries.every(({ line, text }, i) => text.trim() &&
  (i === 0 || line > hotfixLog.entries[i - 1].line)), '热修日志含空行、重复行号或行号乱序。');
requireCoverage(log.entries.length === release.changelogEntryCount && log.entries.length === log.entryCount, '更新日志计数不一致。');
requireCoverage(log.entries.length === new Set(log.entries.map(({ line }) => line)).size, '更新日志含重复原始行号。');
requireCoverage(resources.paths.length === release.resourceChangeCount, '资源变更计数不一致。');
for (const state of Object.keys(resourceStates)) {
  requireCoverage(resources.paths.filter((row) => row.state === state).length === resources.counts[state], `资源状态计数不一致 ${state}`);
}

requireCoverage([preview, previewLog, previewResources, previewValues].every(data => data.targetVersion === previewVersion) &&
  [preview, previewResources, previewValues].every(data => data.baselineVersion === hotfixVersion) &&
  preview.branch === 'unstable', '测试版版本或分支不匹配。');
const previewLines = [[6, 7], [10, 10], [13, 25], [28, 37]].flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));
requireCoverage([preview.changelogEntryCount, previewLog.entryCount, previewLog.entries.length].every(n => n === previewLines.length) &&
  previewLog.entries.every(({ line, text, section }, i) => line === previewLines[i] && section && text.trim()), '热修 2 日志不完整或行序有误。');
const previewMarkdown = await readFile(join(previewDataDir, '..', '01-完整日志.md'), 'utf8');
const translatedRows = previewMarkdown.split(/\r?\n/).filter(row => row.startsWith('- L'));
requireCoverage(translatedRows.length === previewLines.length &&
  previewLog.entries.every(({ line, text }, i) => translatedRows[i] === `- L${line} ${text}`), '热修 2 译文与机读日志不一致。');
const previewPaths = new Set(previewResources.paths.map(item => item.path));
requireCoverage(previewPaths.size === preview.resourceChangeCount && previewPaths.size === previewResources.paths.length &&
  [...previewValues.modules, ...previewValues.changes].every(item => previewPaths.has(item.path)), '热修 2 资源索引不一致。');

const topicCounts = new Map();
for (const entry of log.entries) {
  const topic = byFile.get(entry.readingTopic.file);
  requireCoverage(topic?.chart, `日志 L${entry.line} 缺少专题。`);
  topicCounts.set(topic.key, (topicCounts.get(topic.key) ?? 0) + 1);
}
const topicByKey = new Map(topics.map((topic) => [topic.key, topic]));
const directoryKeys = topicGroups.flatMap(({ keys }) => keys);
requireCoverage(directoryKeys.length === topics.length && topics.every(({ key }) => directoryKeys.includes(key)), '专题目录必须覆盖所有页面。');

const hotfixValues = new Map(hotfixGameplay.entries.map(entry => [entry.id, entry]));
const values = new Map(gameplay.entries.map(entry => {
  const patch = hotfixValues.get(entry.id);
  if (!entry.id.startsWith('plant_') || !patch || !entry.new?.waterPercent) return [entry.id, entry];
  const { waterMinimumPercent, overwaterDamagePerGameSecond, ...changed } = patch.new;
  return [entry.id, {
    ...entry,
    new: {
      ...entry.new,
      ...changed,
      maxVineTiles: changed.maxVineTiles ?? entry.new.maxVineTiles ?? entry.new.fullyGrownHealth / entry.new.healthPerVine,
      waterPercent: [waterMinimumPercent ?? entry.new.waterPercent[0], entry.new.waterPercent[1]],
      damagePerPlantPerGameSecond: {
        ...entry.new.damagePerPlantPerGameSecond,
        OverwaterDamage: overwaterDamagePerGameSecond ?? entry.new.damagePerPlantPerGameSecond.OverwaterDamage,
      },
    },
  }];
}));
const largePlanter = hotfixValues.get('largeplanter').new;
const originalPlanter = values.get('large_planter');
values.set('large_planter', {
  ...originalPlanter,
  new: {
    ...originalPlanter.new,
    basePrice: largePlanter.basePrice,
    ingredients: largePlanter.fabricate.materials,
    returns: largePlanter.deconstruct.materials,
  },
});
const cropRecords = [...values.values()].filter(entry => entry.id.startsWith('plant_') && entry.new?.waterPercent);
const crops = { records: cropRecords, oldCount: cropRecords.filter(record => record.old.growable !== false).length };
const model = { crops, resources, topicCounts, values };

function home() {
  const title = `潜渊症 · 免费伙伴更新 · ${previewVersion} 测试版`;
  const content = `<section class="hero" aria-labelledby="hero-title">
    <div class="container hero-inner">
      <h1 id="hero-title">潜渊症 <span>免费伙伴更新</span></h1>
      <p class="hero-version"><span>${preview.targetVersion} 测试版</span><time datetime="${preview.checkDate}">${preview.checkDate} 核对</time></p>
      <p class="hero-description">船员会提前穿潜水服，不再登上中立艇维修。共用储物柜的加工设备可以单独换装。</p>
      <div class="hero-actions">
        <a class="button primary" href="${topicUrl('hotfix2')}">热修 2 测试版</a>
        <a class="button secondary" href="${topicUrl('hotfix')}">${hotfixVersion} 热修 1</a>
        <a class="button secondary" href="#guide-directory">按玩法查阅</a>
      </div>
    </div>
  </section>
  <div class="container home-main">
    ${figures([
      { label: '测试版日志条目', value: preview.changelogEntryCount, href: `${logUrl()}#hotfix2-log` },
      { label: '测试版变更文件', value: preview.resourceChangeCount, href: `${topicUrl('sources')}#hotfix2-resources` },
      { label: '首发日志条目', value: release.changelogEntryCount, href: `${logUrl()}#companion-log` },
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
      <h2 class="section-title" id="overview-heading">首发价格变动</h2>
      ${highlights(model)}
    </section>
  </div>`;
  return page({ title, description: `潜渊症 ${previewVersion} 测试版、${hotfix.targetVersion} 热修、免费伙伴更新与「港以为家扩展包」(Home & Harbor Expansion)的中文档案。`, active: 'home', content, hero: true });
}

function changelog() {
  const entries = plainLogEntries(log.entries);
  requireCoverage(entries.length === log.entries.length && entries.every(({ line, text }, index) =>
    line === log.entries[index].line && text?.trim()), '完整更新译文与原始日志的行序或数量不匹配。');
  const logList = (rows, prefix = '') => `<ul>${rows.map(({ line, text }) =>
    `<li id="${prefix}L${line}">${escape(text)}</li>`).join('')}</ul>`;
  const logSections = (rows, prefix) => Array.from(Map.groupBy(rows, row => row.section), ([heading, entries]) =>
    `<h3 id="${prefix}${escape(heading)}">${escape(heading)}</h3>${logList(entries, prefix)}`).join('');
  return page({ title: '完整更新 · 潜渊症更新档案', description: '原版热修和免费伙伴更新的中文日志，保留各自的原文行号。', active: 'log', content: `
    <article class="container plain-log" aria-labelledby="log-heading">
      <header><h1 id="log-heading">完整更新</h1>
        <p><a href="#hotfix2-log">${previewVersion} 测试版</a> · <a href="#hotfix-log">${hotfix.targetVersion} 热修 1</a> · <a href="#companion-log">免费伙伴更新首发</a></p></header>
      <section id="hotfix2-log" aria-labelledby="hotfix2-heading">
        <h2 id="hotfix2-heading">${previewVersion} 热修 2 测试版 · ${previewLog.entryCount} 条</h2>
        <p><a href="${topicUrl('hotfix2')}">船员、换装与哨站详解</a> · Steam ${preview.branch} 构建 ${preview.installedBuild} · 行号对应本版 changelog.txt，首条为 <a href="#hotfix2-L6">hotfix2-L6</a>。</p>
        ${logSections(previewLog.entries, 'hotfix2-')}
      </section>
      <section id="hotfix-log" aria-labelledby="hotfix-log-heading">
        <h2 id="hotfix-log-heading">${hotfix.targetVersion} 热修 1 · ${count(hotfixLog.entries.length)} 条</h2>
        <p><a href="${topicUrl('hotfix')}">热修详解与日志以外的变化</a> · <a href="${officialHotfixLog}">${escape(hotfix.changelogTitle)} 原文</a> · 原文行号锚点 <a href="#hotfix-L6">hotfix-L6</a></p>
        ${logSections(hotfixLog.entries, 'hotfix-')}
      </section>
      <section id="companion-log" aria-labelledby="companion-log-heading">
        <h2 id="companion-log-heading">免费伙伴更新首发 · ${count(entries.length)} 条</h2>
        <p>${releaseDate} 发布 · 原归档本机版本 ${release.targetVersion}</p>
        ${logList(entries)}
      </section>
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
  const title = { hotfix2: '测试分支与公开公告', hotfix: '热修版本记录', harbor: '发售与启用', sources: '版本记录' }[topic.key];
  if (title) {
    const { body, sources } = renderPassage(tokens, base, `intro-${topic.key}`, title, { returnTo: 'main' });
    credits.push(sources);
    return body;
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
        return headingHtml + chapterIntro(topic, doc.tokens.slice(0, section.index), base, credits) +
          `<p><a href="${logUrl(base)}#hotfix2-log">热修 2 测试版 · ${previewLog.entryCount} 条</a> · <a href="${logUrl(base)}#hotfix-log">热修 1 日志 · ${hotfixLog.entries.length} 条</a> · <a href="${logUrl(base)}#companion-log">首发日志 · ${log.entries.length} 条</a> · <a href="${base}index.html#guide-directory">按玩法查阅专题</a></p>`;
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

function resourceIndex() {
  return `<section class="document-section resource-index" id="resource-index" data-filter-list>
    <h2>首发资源索引 · ${release.targetVersion}</h2>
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

function previewResourceIndex(base) {
  const dir = `${base}assets/data/hotfix2/`;
  return `<section id="hotfix2-resources" class="document-section">
    <h2>热修 2 测试版 · ${previewVersion}</h2>
    <p>Steam ${preview.branch} 构建 ${preview.installedBuild}。与 ${hotfixVersion} 相比，${count(previewResources.filesComparedPerSide)} 个原版文件中有 ${previewPaths.size} 个内容变化。
    <a href="hotfix2.html#版本与核对范围">比对方法和核对范围</a></p>
    <div class="reference-links">
      <a href="${dir}index.json">本机构建记录</a><a href="${dir}changelog.json">测试版日志</a>
      <a href="${dir}gameplay-values.json">船员判断与资源字段</a><a href="${dir}resources.json">文件指纹对照</a>
    </div>
    <details class="resource-section"><summary>查看 ${previewPaths.size} 个变更文件 ${icon('chevron')}</summary>
      <ul>${Array.from(previewPaths, path => `<li><code>${escape(path)}</code></li>`).join('')}</ul>
    </details>
  </section>`;
}

function hotfixResourceIndex(base) {
  return `<section id="hotfix-resources" class="document-section">
    <h2>热修 1 资源索引 · ${hotfix.targetVersion}</h2>
    <p>原版 ${hotfix.baselineVersion} 与 ${hotfixVersion} 快照各有 ${count(hotfixResources.filesComparedPerSide)} 个文件，其中 ${hotfixResources.paths.length} 个同路径文件变化。相对上次核对的 ${interimResources.baselineVersion}，有 ${interimResources.paths.length} 个同路径文件变化。</p>
    <div class="reference-links">
      <a href="${base}assets/data/hotfix/gameplay-values.json">首发与热修 1 玩法数值</a>
      <a href="${base}assets/data/hotfix/resources.json">与首发的文件指纹对照</a>
      <a href="${base}assets/data/hotfix/${hotfix.collections.interimResources}">与 ${interimResources.baselineVersion} 的指纹对照</a>
      <a href="${base}assets/data/hotfix/localization.json">简中译名对照</a>
    </div>
    <details class="resource-section"><summary>查看 ${hotfixResources.paths.length} 个变更文件 ${icon('chevron')}</summary>
      <ul>${hotfixResources.paths.map(({ path }) => `<li><code>${escape(path)}</code></li>`).join('')}</ul>
    </details>
  </section>`;
}

const previewLinks = {
  overview: '船员穿潜水服的条件',
  campaign: '哨站救援与生物',
  equipment: '共用储物柜的加工设备',
  combat: '友军伤害与义肢',
  network: '联机与模组接口',
  modding: '联机与模组接口',
  hotfix: '对接后的维修与堵漏',
};

function topicPage(topic) {
  const base = '../';
  const doc = documents.get(topic.key);
  const title = topic.name;
  const link = previewLinks[topic.key];
  const previewLink = link
    ? `<a class="text-link" href="hotfix2.html#${encodeURIComponent(link)}">${previewVersion} 测试版 · ${escape(link)}${icon('arrow')}</a>` : '';
  const screenshots = screenshotSections(topic.key, base);
  const hasScreenshots = Object.keys(screenshots).length > 0;
  const visual = sectionIllustration(topicVisuals(topic.key, model, base), 1);
  const credits = [];
  const intro = doc.tokens.slice(0, doc.sections[0]?.index ?? doc.tokens.length);
  const lead = topic.key === 'sources' ? '' : chapterIntro(topic, intro, base, credits);
  const body = lead + renderSections(topic, doc, base, screenshots, credits);
  const sources = credits.filter(Boolean).join('');
  const index = doc.headings.flatMap(({ id, label, level }) => {
    const entry = readingSection(localizedText(label));
    if (level !== 2 && !entry.shortcut) return [];
    return [{ id, title: entry.indexTitle }];
  });
  if (topic.key === 'sources') {
    index.push({ id: 'hotfix2-resources', title: '测试版资源' }, { id: 'hotfix-resources', title: '热修 1 资源' }, { id: 'resource-index', title: '首发资源索引' });
  }
  if (sources) index.push({ id: 'page-sources', title: '出处' });
  const inPage = index.length > 1
    ? `<nav class="section-index" aria-label="本页索引"><strong>本页索引</strong><ul>${index.map(({ id, title }) =>
      `<li><a href="#${encodeURIComponent(id)}">${escape(title)}</a></li>`).join('')}</ul></nav>` : '';
  const resourceSections = topic.key === 'sources' ? previewResourceIndex(base) + hotfixResourceIndex(base) + resourceIndex() : '';
  return page({ title: `${title} · 潜渊症更新档案`, description: topic.blurb, active: 'topics', base, topicKey: topic.key, screenshots: hasScreenshots, guideCharts: ['campaign', 'combat', 'harbor'].includes(topic.key), itemTables: ['combat', 'power'].includes(topic.key), mechanics: ['circuits', 'farming', 'power'].includes(topic.key), content: `
  <div class="container topic-layout">
    ${topicNavigation(topic.key, base)}
    <article class="topic-content">
      <header class="topic-heading"><h1>${escape(title)}</h1><p>${escape(topic.blurb)}</p>${previewLink}</header>
      ${inPage}
      ${visual}
      <div class="document">${body}${resourceSections}
        ${sources ? `<details class="page-sources" id="page-sources"><summary>本页出处${icon('chevron')}</summary>${sources}</details>` : ''}</div>
    </article>
  </div>
  ${hasScreenshots ? diagramDialog() : ''}` });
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

for (const file of previewFiles) assets.add(`assets/data/hotfix2/${file}`);
for (const file of hotfixDataFiles) assets.add(`assets/data/hotfix/${file}`);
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

await Promise.all(['topics', 'assets/data/hotfix', 'assets/data/hotfix2'].map(path => mkdir(join(siteDir, path), { recursive: true })));
await Promise.all([
  ...Array.from(pages, ([file, html]) => writeFile(join(siteDir, file), html.replace(/^[ \t]+$/gm, ''))),
  ...previewFiles.map(file => copyFile(join(previewDataDir, file), join(siteDir, 'assets', 'data', 'hotfix2', file))),
  ...hotfixDataFiles.map(file => copyFile(join(hotfixDataDir, file), join(siteDir, 'assets', 'data', 'hotfix', file))),
]);
console.log(`已生成 ${pages.size} 个静态页面，覆盖 ${previewLog.entryCount} 条测试版日志、${previewPaths.size} 个测试版变更文件、${hotfixLog.entries.length} 条热修 1 日志、${log.entries.length} 条首发日志和 ${hotfixResources.paths.length} 个热修 1 变更文件。`);
