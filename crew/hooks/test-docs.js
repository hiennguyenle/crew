// For the test files only: what a user reads, as one text. The README first, then every page of docs/guide.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const guide = path.join(root, 'docs', 'guide');
const pages = () => ['README.md', ...(fs.existsSync(guide) ? fs.readdirSync(guide).filter((f) => f.endsWith('.md')).sort().map((f) => `docs/guide/${f}`) : [])];
const userDocs = () => pages().map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');

module.exports = { root, pages, userDocs };
