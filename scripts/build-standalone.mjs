#!/usr/bin/env node
/**
 * Empaqueta index.html + styles.css + js/* + datos de fuentes/candidatos en
 * crowffers-standalone.html (1 solo archivo 100% offline).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const stylesCss = fs.readFileSync(path.join(rootDir, 'styles.css'), 'utf8');
const scriptFiles = ['js/seed-data.js', 'js/codes.js', 'js/store.js', 'js/app.js'];

const sourcesPath = path.join(rootDir, 'data/fuentes.json');
const candidatesPath = path.join(rootDir, 'data/candidatos.json');

const embeddedSources = fs.existsSync(sourcesPath)
  ? JSON.parse(fs.readFileSync(sourcesPath, 'utf8')).sources || []
  : [];
const embeddedCandidates = fs.existsSync(candidatesPath)
  ? JSON.parse(fs.readFileSync(candidatesPath, 'utf8')).candidates || []
  : [];

const safeJson = (obj) => JSON.stringify(obj).replace(/<\/script>/gi, '<\\/script>');

const embeddedDataScript = [
  '  <!-- Datos embebidos para funcionamiento 100% offline (file://) -->',
  '  <script>',
  `    window.CROWFFERS_EMBEDDED_SOURCES = ${safeJson(embeddedSources)};`,
  `    window.CROWFFERS_EMBEDDED_CANDIDATES = ${safeJson(embeddedCandidates)};`,
  '  </script>'
].join('\n');

const inlinedScripts = [
  embeddedDataScript,
  ...scriptFiles.map((rel) => {
    const code = fs.readFileSync(path.join(rootDir, rel), 'utf8').replace(/<\/script>/gi, '<\\/script>');
    return `  <!-- Inlined: ${rel} -->\n  <script>\n${code}\n  </script>`;
  })
].join('\n\n');

let standalone = indexHtml.replace(
  '<link rel="stylesheet" href="styles.css" />',
  `<style>\n${stylesCss}\n  </style>`
);

standalone = standalone.replace(
  /<!-- Scripts en orden compatible con file:\/\/ y HTTP -->[\s\S]*?<script src="js\/app\.js"><\/script>/,
  `<!-- Versión autocontenida (1 solo archivo, 100% offline) -->\n${inlinedScripts}`
);

standalone = standalone.replace(
  '<a href="crowffers-standalone.html">Versión 1 solo archivo</a>',
  '<a href="index.html">Versión modular</a>'
);

const outPath = path.join(rootDir, 'crowffers-standalone.html');
fs.writeFileSync(outPath, standalone, 'utf8');
const kb = (Buffer.byteLength(standalone, 'utf8') / 1024).toFixed(1);
console.log(`Built crowffers-standalone.html (${kb} KB)`);
