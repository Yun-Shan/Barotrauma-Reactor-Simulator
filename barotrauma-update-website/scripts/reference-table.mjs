import { escape } from './render.mjs';

export function referenceTable(caption, columns, rows, { codeLabels = false } = {}) {
  return `<table class="comparison">
    <caption><strong>${escape(caption)}</strong></caption>
    <thead><tr>${columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([label, ...cells]) => `<tr>
      <th scope="row">${codeLabels ? `<code>${escape(label)}</code>` : escape(label)}</th>
      ${cells.map(cell => `<td>${escape(cell)}</td>`).join('')}
    </tr>`).join('')}</tbody></table>`;
}
