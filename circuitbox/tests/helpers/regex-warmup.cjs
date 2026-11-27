'use strict';
// Warm the JS regex interpreter before wall-clock-sensitive semantic tests.
// The component's 1 ms / 3 consecutive and 50 ms guards remain unchanged.
const { parseBlueprint } = require('../..');
const { DotNetRegex } = require('../../regex');
const candidate = require('../../tools/refine-notification-blueprints.cjs').candidates().find(c => c.id === 'warning_lookup');
const b = parseBlueprint(candidate.text);
const regex = new DotNetRegex(b.components.find(c => c.id === candidate.map[12]).properties.Expression);
const table = b.components.find(c => c.id === candidate.map[15]).properties.Separator;
for (let i = 0; i < 2000; i++) regex.match(String(i % 111) + table);
const selection = require('../../tools/apply-library-refinements.cjs');
selection.warmManualRegex([selection.build().find(c => c.family === 'manual-plant')]);
