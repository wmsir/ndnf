// Shared plumbing for the structural guards (scripts/guards/rules.mjs, scripts/test-guards.mjs).
// Rules only ever see a `ctx` ({ read, exists, list }) so the same rule runs on the live checkout
// (disk context) and on frozen copies of real past mistakes (memory context = the "prove it fails" suite).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export function repoRoot() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
}

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'Pods', 'art-src', 'release', 'out', '.gradle']);
const TEXT_EXTS = new Set([
  '.ts', '.tsx', '.mjs', '.cjs', '.js', '.css', '.html', '.md', '.json', '.xml', '.plist',
  '.strings', '.yml', '.yaml', '.txt', '.gradle', '.java', '.kt', '.swift', '.webmanifest',
]);

const norm = (p) => p.replace(/\\/g, '/');

export function diskContext(root = repoRoot(), { includeDist = true } = {}) {
  const walk = (relDir, exts, out) => {
    const abs = path.join(root, relDir);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (ent.isDirectory()) {
        if (IGNORED_DIRS.has(ent.name)) continue;
        walk(norm(path.join(relDir, ent.name)), exts, out);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (!exts || exts.includes(ext)) out.push(norm(path.join(relDir, ent.name)));
      }
    }
  };
  return {
    kind: 'disk',
    root,
    includeDist,
    read(rel) {
      const full = path.join(root, rel);
      return fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full, 'utf8') : null;
    },
    exists(rel) {
      return fs.existsSync(path.join(root, rel));
    },
    list(relDir, exts = [...TEXT_EXTS]) {
      const out = [];
      if (relDir === 'dist') {
        if (includeDist) walk('dist', exts, out);
        return out.sort();
      }
      if (relDir === '') {
        // single files in the root (index.html, package.json, README.md, ...)
        for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
          if (ent.isFile() && exts.includes(path.extname(ent.name).toLowerCase())) out.push(ent.name);
        }
        return out.sort();
      }
      walk(norm(relDir), exts, out);
      return out.sort();
    },
  };
}

/** In-memory context for fixtures: `files` is `{ 'src/ui/hud.ts': '...' }`. */
export function memoryContext(files) {
  const map = new Map(Object.entries(files).map(([k, v]) => [norm(k), v]));
  return {
    kind: 'memory',
    read: (rel) => (map.has(norm(rel)) ? map.get(norm(rel)) : null),
    exists: (rel) => map.has(norm(rel)),
    list(relDir, exts) {
      const prefix = relDir === '' ? '' : `${norm(relDir).replace(/\/$/, '')}/`;
      return [...map.keys()]
        .filter((k) => (prefix ? k.startsWith(prefix) : !k.includes('/')))
        .filter((k) => !exts || exts.includes(path.extname(k).toLowerCase()))
        .sort();
    },
  };
}

export function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

/** Every string literal / template text chunk in TS or JS source (comments & identifiers are ignored). */
export function stringLiterals(src, fileName = 'scan.ts') {
  const out = [];
  const kind = /\.(m?js|cjs)$/.test(fileName) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true, kind);
  const visit = (node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      if (node.text) out.push({ text: node.text, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

// ----------------------------------------------------------------------------
// Minimal CSS reader: enough to ask "which rules set what, under which @media".
// ----------------------------------------------------------------------------

function splitOutsideParens(text, sep) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === sep && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

/**
 * Returns `[{ selectors: string[], media: string[], decls: Map<prop,value>, line }]` for every style rule.
 * `@keyframes`, `@font-face` and other body-less-of-selectors at-rules are skipped.
 */
export function parseCss(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const rules = [];
  const stack = []; // frames: { kind: 'at' | 'rule' | 'skip', header, body, line }
  let buf = '';
  let bufLine = 0;
  let line = 1;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\n') line += 1;
    const top = stack[stack.length - 1];
    if (ch === '{') {
      if (top && (top.kind === 'skip' || top.kind === 'rule')) {
        stack.push({ kind: 'skip', header: '', body: '', line });
        continue;
      }
      const header = buf.trim();
      const hLine = bufLine || line;
      buf = '';
      bufLine = 0;
      if (header.startsWith('@')) {
        const name = /^@([\w-]+)/.exec(header)?.[1] ?? '';
        const skip = /keyframes|font-face|page|property|counter-style|font-feature-values/.test(name);
        stack.push({ kind: skip ? 'skip' : 'at', header, body: '', line: hLine });
      } else {
        stack.push({ kind: 'rule', header, body: '', line: hLine });
      }
      continue;
    }
    if (ch === '}') {
      const frame = stack.pop();
      if (frame && frame.kind === 'rule') {
        const decls = new Map();
        for (const d of splitOutsideParens(frame.body, ';')) {
          const idx = d.indexOf(':');
          if (idx <= 0) continue;
          decls.set(d.slice(0, idx).trim().toLowerCase(), d.slice(idx + 1).trim().replace(/\s*!important\s*$/i, '').trim());
          if (/!important\s*$/i.test(d)) decls.set(`${d.slice(0, idx).trim().toLowerCase()}!important`, 'true');
        }
        rules.push({
          selectors: splitOutsideParens(frame.header, ',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean),
          media: stack.filter((f) => f.kind === 'at').map((f) => f.header.replace(/\s+/g, ' ')),
          decls,
          line: frame.line,
        });
      }
      buf = '';
      bufLine = 0;
      continue;
    }
    if (top && top.kind === 'rule') {
      top.body += ch;
    } else if (!top || top.kind === 'at') {
      if (!bufLine && /\S/.test(ch)) bufLine = line;
      buf += ch;
    }
  }
  return rules;
}

export function px(value) {
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(String(value ?? '').trim());
  return m ? Number(m[1]) : Number.NaN;
}

/** `<tag ... id="x"> ... </tag>` block (template-literal safe: counts <div> nesting). Returns null if absent. */
export function elementBlock(src, idAttr) {
  const at = src.indexOf(`id="${idAttr}"`);
  if (at < 0) return null;
  const start = src.lastIndexOf('<', at);
  const tagName = /^<([a-z0-9-]+)/i.exec(src.slice(start))?.[1] ?? 'div';
  const open = new RegExp(`<${tagName}\\b`, 'gi');
  const close = new RegExp(`</${tagName}>`, 'gi');
  let depth = 0;
  const tokens = [];
  const slice = src.slice(start);
  for (const m of slice.matchAll(open)) tokens.push({ i: m.index, d: 1 });
  for (const m of slice.matchAll(close)) tokens.push({ i: m.index, d: -1 });
  tokens.sort((a, b) => a.i - b.i);
  for (const t of tokens) {
    depth += t.d;
    if (depth === 0) {
      const end = start + t.i + `</${tagName}>`.length;
      return { text: src.slice(start, end), start, line: lineOf(src, start) };
    }
  }
  return { text: src.slice(start), start, line: lineOf(src, start) };
}

// ----------------------------------------------------------------------------
// Exceptions: `// guard-allow: <rule> reason="..." expires=YYYY-MM-DD approved-by=<human>`
// on the offending line or the line above it.
// ----------------------------------------------------------------------------

const ALLOW_RE = /guard-allow:\s*([\w-]+)([^\n]*)/;

export function findAllowance(text, lineNo, ruleId, today) {
  const lines = text.split('\n');
  for (const n of [lineNo, lineNo - 1]) {
    const l = lines[n - 1];
    if (!l) continue;
    const m = ALLOW_RE.exec(l);
    if (!m || m[1] !== ruleId) continue;
    const rest = m[2];
    const reason = /reason="([^"]+)"/.exec(rest)?.[1];
    const expires = /expires=(\d{4}-\d{2}-\d{2})/.exec(rest)?.[1];
    const approver = /approved-by=(\S+)/.exec(rest)?.[1];
    if (!reason || !expires || !approver) {
      return { ok: false, why: `guard-allow for "${ruleId}" needs reason="...", expires=YYYY-MM-DD and approved-by=<human>` };
    }
    if (expires < today) return { ok: false, why: `guard-allow for "${ruleId}" expired on ${expires} (approved-by=${approver}); fix the code or get a new approval` };
    return { ok: true };
  }
  return null;
}
