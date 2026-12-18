// The doc rules of the watch app: no dates and no history notes in the docs, only the statuses
// planned, built and verified, no broken relative links, and code comments that cite a
// heading of SPEC.md or platform.md that exists. Status lives only in watch-app/spec/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const APP = join(REPO, 'watch-app')
const SPEC = join(APP, 'spec', 'SPEC.md')
const PLATFORM = join(APP, 'platform.md')

const DOCS = [
  '.claude/skills/reviewing-ha-app-changes/SKILL.md',
  '.claude/skills/developing-ha-menu/SKILL.md',
  '.claude/skills/deploying-ha-app/SKILL.md',
  'README.md',
  'dev/README.md',
  'docs/README.md',
  'docs/01-what-it-is.md',
  'docs/02-requirements.md',
  'docs/03-install.md',
  'docs/04-set-up.md',
  'docs/05-build-the-menu.md',
  'docs/06-use-on-the-watch.md',
  'docs/07-demo-mode.md',
  'docs/08-troubleshooting.md',
  'docs/09-privacy-and-security.md',
  'docs/10-remove.md',
  'docs/privacy.md',
  'docs/images/README.md',
  'design/README.md',
  'watch-app/CLAUDE.md',
  'watch-app/README.md',
  'watch-app/platform.md',
  'watch-app/store/README.md',
  'watch-app/store/en-US.md',
  'watch-app/store/sk-SK.md',
  'watch-app/store/review-notes.md',
  'watch-app/spec/SPEC.md',
  'watch-app/spec/screens.json',
  'watch-app/app/README.md',
]
const STATUS = ['planned', 'built', 'verified']

const rel = (p) => relative(REPO, p)
const read = (p) => readFileSync(join(REPO, p), 'utf8')
const existing = () => DOCS.filter((p) => existsSync(join(REPO, p)))

// Each match of re in text, as "file:line: match".
function hits(file, text, re) {
  const out = []
  text.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(re)) out.push(`${file}:${i + 1}: ${m[0]}`)
  })
  return out
}

function walk(dir, ext, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, ext, out)
    else if (p.endsWith(ext)) out.push(p)
  }
  return out
}

// The names that a citation can give: each heading, and each bold lead without its period.
function anchors(file) {
  const md = readFileSync(file, 'utf8')
  const names = new Set()
  for (const m of md.matchAll(/^#{1,6}[ \t]+(.+?)[ \t#]*$/gm)) names.add(m[1].trim())
  for (const m of md.matchAll(/\*\*([^*\n]+?)\.?\*\*/g)) names.add(m[1].trim())
  return names
}

// The citations of a doc in the code: DOC, "X" or DOC "X". A citation can wrap over two
// comment lines; the comment marks of the next line are removed.
function citations(doc) {
  const files = [...walk(join(APP, 'app'), '.js'), ...walk(join(APP, 'tools'), '.py')]
  const re = new RegExp(`(?<![\\w-])${doc.replace('.', '\\.')},?\\s*"([^"]{1,120})"`, 'g')
  const out = []
  for (const f of files) {
    const text = readFileSync(f, 'utf8')
    for (const m of text.matchAll(re)) {
      const name = m[1].replace(/\s*\n\s*(\/\/+|#+|\*+)?\s*/g, ' ').trim()
      const line = text.slice(0, m.index).split('\n').length
      out.push({ where: `${rel(f)}:${line}`, name })
    }
  }
  return out
}

test('each checked doc exists', () => {
  assert.deepEqual(DOCS.filter((p) => !existsSync(join(REPO, p))), [])
})

test('platform.md exists and research.md does not', () => {
  assert.ok(existsSync(PLATFORM), 'watch-app/platform.md is missing')
  assert.ok(!existsSync(join(APP, 'research.md')), 'watch-app/research.md still exists: its facts go to platform.md')
})

test('the docs have no dates (git history keeps them)', () => {
  const bad = existing().flatMap((p) => hits(p, read(p), /\b20\d\d-\d\d-\d\d\b/g))
  assert.deepEqual(bad, [])
})

test('the docs have no "(changed ... from ...)" history notes', () => {
  const bad = existing().flatMap((p) => hits(p, read(p), /\(changed\b[^)]*\bfrom\b/gi))
  assert.deepEqual(bad, [])
})

test('each screen of screens.json has the status planned, built or verified', () => {
  const screens = JSON.parse(read('watch-app/spec/screens.json')).screens
  const bad = screens
    .filter((s) => !STATUS.includes(s.status) || 'later' in s)
    .map((s) => `screen ${s.id}: ${JSON.stringify(s.status)}${'later' in s ? ', "later": ' + s.later : ''}`)
  assert.deepEqual(bad, [])
})

test('each status cell of a SPEC.md table is planned, built or verified', () => {
  const bad = []
  readFileSync(SPEC, 'utf8').split('\n').forEach((line, i) => {
    if (!line.trim().startsWith('|')) return
    for (const cell of line.split('|').map((c) => c.trim())) {
      if (/^(planned|built|verified|later)$/i.test(cell) && !STATUS.includes(cell)) {
        bad.push(`watch-app/spec/SPEC.md:${i + 1}: ${cell}`)
      }
    }
  })
  assert.deepEqual(bad, [])
})

test('each relative link of the docs goes to a file or folder that exists', () => {
  const bad = []
  for (const p of existing().filter((f) => f.endsWith('.md'))) {
    // Links in code (fences and spans) are examples, not links.
    const text = read(p).replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, (b) => b.replace(/[^\n]/g, ' '))
      .replace(/`[^`\n]*`/g, (c) => ' '.repeat(c.length))
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
        let target = m[1]
        if (/^(https?:|mailto:)/i.test(target)) continue
        target = target.split('#')[0].split('?')[0]
        if (!target) continue
        try {
          target = decodeURIComponent(target)
        } catch {
          // keep it as it is
        }
        const abs = resolve(dirname(join(REPO, p)), target)
        if (abs !== REPO && !abs.startsWith(REPO + sep)) continue // outside the repository
        if (!existsSync(abs)) bad.push(`${p}:${i + 1}: ${m[1]}`)
      }
    })
  }
  assert.deepEqual(bad, [])
})

test('each code citation of SPEC.md names a heading or a bold lead of SPEC.md', () => {
  const names = anchors(SPEC)
  const all = citations('SPEC.md')
  assert.ok(all.length > 0, 'no SPEC.md citation found: the pattern of the test is wrong')
  const bad = all.filter((c) => !names.has(c.name)).map((c) => `${c.where}: SPEC.md, "${c.name}"`)
  assert.deepEqual(bad, [])
})

test('each code citation of platform.md names a heading or a bold lead of platform.md', () => {
  const all = citations('platform.md')
  if (!all.length) return
  assert.ok(existsSync(PLATFORM), 'the code cites platform.md, but it is missing')
  const names = anchors(PLATFORM)
  const bad = all.filter((c) => !names.has(c.name)).map((c) => `${c.where}: platform.md, "${c.name}"`)
  assert.deepEqual(bad, [])
})

test('no code file cites research.md', () => {
  const files = [...walk(join(APP, 'app'), '.js'), ...walk(join(APP, 'tools'), '.py')]
  const bad = files.flatMap((f) => hits(rel(f), readFileSync(f, 'utf8'), /(?<![\w-])research\.md/g))
  assert.deepEqual(bad, [])
})
