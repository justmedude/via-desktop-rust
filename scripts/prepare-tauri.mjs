import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dest=path.join(root,'public-tauri');
fs.rmSync(dest,{recursive:true,force:true});
fs.cpSync(path.join(root,'public'),dest,{recursive:true});
fs.copyFileSync(path.join(root,'scripts/tauri-bridge.js'),path.join(dest,'tauri-bridge.js'));
const fonts=path.join(dest,'desktop-fonts');
fs.mkdirSync(path.join(fonts,'files'),{recursive:true});
const styles=[];
for(const [pkg,weights] of [['@fontsource/fira-sans',[300,400,500,700]],['@fontsource/fira-sans-condensed',[300,400,500]]]) {
 const dir=path.dirname(require.resolve(pkg+'/package.json'));
 for(const weight of weights) {
  const css=fs.readFileSync(path.join(dir,weight+'.css'),'utf8');styles.push(css);
  for(const match of css.matchAll(/url\(\.\/files\/([^)]+)\)/g))fs.copyFileSync(path.join(dir,'files',match[1]),path.join(fonts,'files',match[1]));
 }
 fs.copyFileSync(path.join(dir,'LICENSE'),path.join(fonts,pkg.split('/')[1]+'-LICENSE'));
}
fs.writeFileSync(path.join(fonts,'fonts.css'),styles.join('\n'));
let html=fs.readFileSync(path.join(dest,'index.html'),'utf8');
html=html.replace('<head>','<head>\n<script src="/tauri-bridge.js"></script>\n<link rel="stylesheet" href="/desktop-fonts/fonts.css">');
html=html.replace(/<link\b[^>]*href="https:\/\/fonts\.[^"]*"[^>]*>/g,'');
fs.writeFileSync(path.join(dest,'index.html'),html);

// Avoid remote @font-face declarations overriding the bundled Latin glyphs in WebKit.
for(const file of fs.readdirSync(path.join(dest,'assets'))) {
 if(file.endsWith('.css')) {
  const full=path.join(dest,'assets',file);
  fs.writeFileSync(full,fs.readFileSync(full,'utf8').replace(/@import\s*(?:url\([^)]*fonts\.googleapis\.com[^)]*\)|["'][^"']*fonts\.googleapis\.com[^"']*["'])\s*;/g,''));
 }
}
