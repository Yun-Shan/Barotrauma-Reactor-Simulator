import { readFileSync } from 'node:fs';

// Keep the original source-line numbers so a missing or reordered translation fails the build.
const translationFile = new URL('./changelog.zh-CN.tsv', import.meta.url);
const translations = readFileSync(translationFile, 'utf8').trimEnd().split(/\r?\n/).map(row => {
  const match = /^(\d+)\t([^\t]+)$/.exec(row);
  if (!match) throw new Error(`Invalid changelog translation: ${row}`);
  return { line: Number(match[1]), text: match[2] };
});

export function plainLogEntries(entries) {
  if (entries.length !== translations.length) {
    throw new Error(`Expected ${entries.length} changelog translations, found ${translations.length}`);
  }
  return entries.map((entry, index) => {
    const translation = translations[index];
    if (translation.line !== entry.line || (index > 0 && translation.line <= translations[index - 1].line)) {
      throw new Error(`Changelog translation out of sequence at source line ${entry.line}`);
    }
    return translation;
  });
}
