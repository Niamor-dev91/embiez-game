// Vérification qualité du code avant build/déploiement.
// Usage : node scripts/check-quality.mjs
// Exit code 0 = OK, 1 = erreurs bloquantes.
// Aucune dépendance externe requise (Node.js >= 18).

import { readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const errors = [];
const warnings = [];

function err(msg) { errors.push(msg); }
function warn(msg) { warnings.push(msg); }

// ── 1. Fichiers obligatoires ──────────────────────────────────────────────
const requiredFiles = [
  'index.html',
  'package.json',
  'vite.config.js',
  'src/main.js',
  'src/Game.js',
  'src/config.js',
];
for (const f of requiredFiles) {
  if (!existsSync(join(ROOT, f))) err(`Fichier obligatoire manquant : ${f}`);
}

// ── 2. Syntaxe de tous les fichiers JS/MJS ───────────────────────────────
const skipDirs = new Set(['node_modules', 'dist', '.git', 'resources']);
const jsExtensions = new Set(['.js', '.mjs']);

function walk(dir) {
  const entries = readdirSync(dir);
  for (const entry of entries) {
    if (skipDirs.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full);
    } else if (jsExtensions.has(extname(entry))) {
      checkSyntax(full);
    }
  }
}

function checkSyntax(file) {
  const rel = relative(ROOT, file);
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch {
    err(`Erreur de syntaxe dans ${rel}`);
  }
}

walk(ROOT);

// ── 3. Patterns suspects dans le code source ──────────────────────────────
// console.log laissés en debug (autorise console.warn / console.error)
const srcDir = join(ROOT, 'src');
const suspiciousPatterns = [
  { re: /console\.log\s*\(/g, msg: 'console.log de debug détecté' },
  { re: /debugger\s*;/g, msg: 'instruction debugger laissée dans le code' },
];

function walkSrc(dir) {
  for (const entry of readdirSync(dir)) {
    if (skipDirs.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) { walkSrc(full); continue; }
    if (!jsExtensions.has(extname(entry))) continue;
    const rel = relative(ROOT, full);
    const content = execFileSync('cat', [full], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    for (const { re, msg } of suspiciousPatterns) {
      const matches = content.match(re);
      if (matches) warn(`${rel} : ${msg} (${matches.length}x)`);
    }
  }
}
if (existsSync(srcDir)) walkSrc(srcDir);

// ── 4. Taille du bundle après build ───────────────────────────────────────
const distDir = join(ROOT, 'dist');
const MAX_DIST_MB = 15; // limite arbitraire, le jeu fait ~2-3 Mo actuellement
if (existsSync(distDir)) {
  let totalBytes = 0;
  (function walkDist(dir) {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) walkDist(full);
      else totalBytes += st.size;
    }
  })(distDir);
  const mb = totalBytes / (1024 * 1024);
  if (mb > MAX_DIST_MB) {
    err(`Bundle trop lourd : ${mb.toFixed(1)} Mo > ${MAX_DIST_MB} Mo`);
  } else {
    console.log(`  Taille du bundle dist/ : ${mb.toFixed(2)} Mo (limite ${MAX_DIST_MB} Mo)`);
  }
} else {
  warn('Dossier dist/ absent — lancez "npm run build" avant ce check pour valider la taille du bundle');
}

// ── Résumé ────────────────────────────────────────────────────────────────
console.log('');
for (const w of warnings) console.log(`  ⚠ ${w}`);
if (errors.length > 0) {
  console.error(`\n❌ ${errors.length} erreur(s) bloquante(s) :`);
  for (const e of errors) console.error(`   ${e}`);
  process.exit(1);
}
console.log(`\n✅ Qualité OK — ${warnings.length} avertissement(s)`);
process.exit(0);
