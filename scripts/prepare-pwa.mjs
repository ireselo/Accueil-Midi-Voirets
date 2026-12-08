// Script post-export web : configure les métadonnées PWA, les chemins relatifs
// (compatibles GitHub Pages /Accueil-Midi-Voirets/ et domaine racine) et .nojekyll.
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const publicDir = path.resolve(process.cwd(), 'public');
const indexHtmlPath = path.join(distDir, 'index.html');

if (!fs.existsSync(indexHtmlPath)) {
  console.error('Erreur : dist/index.html introuvable. Lancez d’abord "expo export --platform web".');
  process.exit(1);
}

// 1. Copier les fichiers statiques de public/ vers dist/ (icônes, manifest.json, sw.js)
function copyDirSync(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}
copyDirSync(publicDir, distDir);

// 2. Mettre à jour dist/index.html avec chemins relatifs + balises PWA + enregistrement Service Worker
let html = fs.readFileSync(indexHtmlPath, 'utf8');

html = html.replace('<html lang="en">', '<html lang="fr">');
// Rendre les chemins /_expo/... relatifs pour GitHub Pages (/Accueil-Midi-Voirets/) et racine
html = html.replace(/(src|href)="\/_expo\//g, '$1="./_expo/');
html = html.replace(/(src|href)="\/favicon/g, '$1="./favicon');

const pwaHeadTags = [
  !html.includes('name="theme-color"') ? '    <meta name="theme-color" content="#15803D" />' : null,
  '    <meta name="description" content="Menus du jour, réservations de repas, codes QR et gestion de la cafétéria scolaire des Voirets." />',
  '    <meta name="apple-mobile-web-app-capable" content="yes" />',
  '    <meta name="apple-mobile-web-app-status-bar-style" content="default" />',
  '    <meta name="apple-mobile-web-app-title" content="Midi-Voirets" />',
  '    <meta name="mobile-web-app-capable" content="yes" />',
  '    <link rel="manifest" href="./manifest.json" />',
  '    <link rel="icon" type="image/png" href="./favicon.png" />',
  '    <link rel="apple-touch-icon" href="./icons/apple-touch-icon.png" />',
]
  .filter(Boolean)
  .join('\n');

if (!html.includes('rel="manifest"')) {
  html = html.replace('</head>', `${pwaHeadTags}\n  </head>`);
}

const swRegisterScript = `
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  </script>`;

if (!html.includes('serviceWorker.register')) {
  html = html.replace('</body>', `${swRegisterScript}\n</body>`);
}

fs.writeFileSync(indexHtmlPath, html, 'utf8');

// 3. Fichiers requis par GitHub Pages (.nojekyll pour ne pas ignorer _expo/ + 404.html)
fs.writeFileSync(path.join(distDir, '.nojekyll'), '', 'utf8');
fs.copyFileSync(indexHtmlPath, path.join(distDir, '404.html'));

console.log('✅ Build PWA Web prêt dans dist/ (manifest, icônes, sw.js, chemins relatifs et .nojekyll).');
