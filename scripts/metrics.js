/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */

/**
 * Shows lines of code and unit test coverage per area of the source code.
 *
 *   npm run metrics               lines of code + coverage (runs the unit tests)
 *   npm run metrics -- --loc      lines of code only
 *   npm run metrics -- --save     also add a row to scripts/metrics-history.csv
 *
 * Coverage is the share of lines in files of src/ which the unit tests execute.
 * Files no test loads count as 0%. The e2e tests are not measured.
 */
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

// Run through npx, as the postinstall of this project makes adding packages slow
const C8 = 'c8@12.0.0';
const ROOT = path.resolve(__dirname, '..');
const REPORT_DIR = 'coverage/unit';
// Generated files and files without code
const NOT_MEASURED = [
  'src/renderer/extconfig.js',
  'src/renderer/extension-config.ts',
  '**/*.d.ts',
];
const HISTORY_FILE = 'scripts/metrics-history.csv';
const HISTORY_COLUMNS = [
  'date',
  'version',
  'commit',
  'srcFiles',
  'srcCode',
  'testCode',
  'coverage',
];
const USAGE = 'Usage: npm run metrics -- [--loc | --save]';

const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });

function listSourceFiles(...dirs) {
  return git(
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    ...dirs,
  )
    .split('\0')
    .filter((file) => /\.[jt]sx?$/.test(file))
    .filter((file) => fs.existsSync(path.join(ROOT, file)));
}

/** Counts a line with code and a comment as code */
function countLines(file) {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const lineOf = (pos) => source.getLineAndCharacterOfPosition(pos).line;
  const codeLines = new Set();

  const visit = (node) => {
    if (
      node.kind === ts.SyntaxKind.EndOfFileToken ||
      (node.kind >= ts.SyntaxKind.FirstJSDocNode &&
        node.kind <= ts.SyntaxKind.LastJSDocNode)
    ) {
      return;
    }
    const children = node.getChildren(source);
    if (children.length > 0) {
      children.forEach(visit);
    } else if (node.getWidth(source) > 0) {
      const last = lineOf(node.getEnd() - 1);
      for (let line = lineOf(node.getStart(source)); line <= last; line++) {
        codeLines.add(line);
      }
    }
  };
  visit(source);

  const counts = { files: 1, code: 0, comment: 0, blank: 0 };
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  lines.forEach((line, i) => {
    if (!line.trim()) counts.blank++;
    else if (codeLines.has(i)) counts.code++;
    else counts.comment++;
  });
  return counts;
}

/** src/renderer/hooks/a.ts -> src/renderer/hooks, src/main/b/c.ts -> src/main */
function areaOf(file) {
  const parts = file.split('/').slice(0, -1);
  return parts.slice(0, parts[1] === 'renderer' ? 3 : 2).join('/');
}

function addTo(target, values) {
  for (const [key, value] of Object.entries(values)) {
    target[key] = (target[key] || 0) + value;
  }
  return target;
}

/** Runs the unit tests and returns the line coverage by file, e.g. src/main/a.ts */
function collectCoverage() {
  const summaryFile = path.join(ROOT, REPORT_DIR, 'coverage-summary.json');
  // An old report must not be taken for the result of this run
  fs.rmSync(summaryFile, { force: true });
  console.log('Running the unit tests with coverage...');
  const result = spawnSync(
    'npx',
    [
      '--yes',
      C8,
      '--all',
      '--src=src',
      '--include=src/**',
      '--exclude-after-remap',
      ...NOT_MEASURED.map((pattern) => `--exclude=${pattern}`),
      `--reports-dir=${REPORT_DIR}`,
      '--reporter=json-summary',
      '--reporter=html',
      'node',
      'node_modules/@playwright/test/cli.js',
      'test',
      '--config=playwright.unit.js',
      '--reporter=dot',
    ],
    {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      shell: process.platform === 'win32', // npx is a .cmd file there
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0 || !fs.existsSync(summaryFile)) {
    console.error(result.stdout + result.stderr);
    throw new Error('The unit tests failed, so there is no coverage.');
  }
  const { total, ...files } = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));
  return new Map(
    Object.entries(files).map(([file, { lines }]) => [
      path.relative(ROOT, file).split(path.sep).join('/'),
      { lines: lines.total, covered: lines.covered },
    ]),
  );
}

const percent = ({ covered, lines }) =>
  lines ? ((covered / lines) * 100).toFixed(1) : '';

function printTable(rows) {
  const number = (value) => value.toLocaleString('en-US');
  const cells = rows.map(([name, sum]) => [
    name,
    number(sum.files),
    number(sum.code),
    number(sum.comment),
    number(sum.blank),
    sum.lines ? percent(sum) + '%' : '-',
  ]);
  cells.unshift(['Area', 'Files', 'Code', 'Comments', 'Blank', 'Coverage']);
  const widths = cells[0].map((_, i) =>
    Math.max(...cells.map((row) => row[i].length)),
  );
  const print = (row) =>
    console.log(
      row
        .map((cell, i) =>
          i ? cell.padStart(widths[i]) : cell.padEnd(widths[i]),
        )
        .join('  '),
    );
  console.log();
  cells.forEach((row, i) => {
    print(row);
    if (i === 0) print(widths.map((width) => '-'.repeat(width)));
  });
  console.log();
}

function readLastSaved() {
  const file = path.join(ROOT, HISTORY_FILE);
  if (!fs.existsSync(file)) return undefined;
  const rows = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(1);
  if (rows.length === 0) return undefined;
  const values = rows[rows.length - 1].split(',');
  return Object.fromEntries(
    HISTORY_COLUMNS.map((name, i) => [name, values[i]]),
  );
}

function printChange(current, last) {
  const change = (key, digits = 0) => {
    const diff = Number(current[key]) - Number(last[key]);
    return (diff > 0 ? '+' : '') + diff.toFixed(digits);
  };
  const parts = [
    `${change('srcCode')} lines in src`,
    `${change('testCode')} lines in tests`,
  ];
  if (current.coverage) parts.push(`${change('coverage', 1)} points coverage`);
  console.log(
    `Since ${last.date} (${last.version}, ${last.commit}): ${parts.join(', ')}`,
  );
}

function save(current) {
  const file = path.join(ROOT, HISTORY_FILE);
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, HISTORY_COLUMNS.join(',') + '\n');
  }
  fs.appendFileSync(
    file,
    HISTORY_COLUMNS.map((name) => current[name]).join(',') + '\n',
  );
  console.log(`Saved to ${HISTORY_FILE}`);
}

function main() {
  const args = process.argv.slice(2);
  const locOnly = args.includes('--loc');
  const shouldSave = args.includes('--save');
  if (
    args.some((arg) => arg !== '--loc' && arg !== '--save') ||
    (locOnly && shouldSave) // the history needs the coverage
  ) {
    throw new Error(USAGE);
  }

  const coverage = locOnly ? new Map() : collectCoverage();
  const areas = new Map();
  const totals = { src: {}, tests: {} };
  for (const file of listSourceFiles('src', 'tests/unit', 'tests/e2e')) {
    const counts = { ...countLines(file), ...coverage.get(file) };
    const area = areaOf(file);
    areas.set(area, addTo(areas.get(area) || {}, counts));
    addTo(totals[file.split('/')[0]], counts);
  }

  const inDir = (dir) =>
    [...areas].filter(([name]) => name.startsWith(dir)).sort();
  printTable([
    ...inDir('src'),
    ['Total src', totals.src],
    ...inDir('tests'),
    ['Total tests', totals.tests],
  ]);

  const dirty = git('status', '--porcelain', '--', 'src', 'tests').trim();
  const current = {
    date: new Date().toISOString().slice(0, 10),
    version: require('../release/app/package.json').version,
    commit: git('rev-parse', '--short', 'HEAD').trim() + (dirty ? '+' : ''),
    srcFiles: totals.src.files,
    srcCode: totals.src.code,
    testCode: totals.tests.code,
    coverage: percent(totals.src),
  };
  const last = readLastSaved();
  if (last) printChange(current, last);
  if (!locOnly) console.log(`Coverage by file: ${REPORT_DIR}/index.html`);
  if (shouldSave) save(current);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
