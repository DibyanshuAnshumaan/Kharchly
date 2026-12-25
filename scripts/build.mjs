import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import * as esbuild from 'esbuild';
import { compile } from 'tailwindcss';
import { makeImages } from './images.mjs';

const require = createRequire(import.meta.url);
const OUT = process.env.OUT ?? 'docs'; // the folder GitHub Pages publishes
const target = ['safari16.4', 'chrome111', 'firefox113'];
const { version, cloud: address = '' } = JSON.parse(await readFile('package.json', 'utf8'));
const cloud = process.env.CLOUD ?? address; // the backup server
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp('public', OUT, { recursive: true });
const launchTags = await makeImages(OUT);

const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((f) => (f.isDirectory() ? walk(join(dir, f.name)) : [join(dir, f.name)])))).flat();

// The notice at the top of the finished files, and the licences of the open source parts inside them.
const NOTICE = `/*! Kharchly ${version}. Copyright (c) 2026 Dibyanshu Anshumaan. All rights reserved. Open source parts: see licenses.txt */\n`;
const licence = async (name, end) => (await readFile(`node_modules/${name}/LICENSE`, 'utf8')).split(end ?? '\0')[0].trim();
const mit = (await licence('react')).split('\n\n').slice(2).join('\n\n');
const parts = [
  ['React, React DOM and Scheduler', await licence('react')],
  ['Tailwind CSS', await licence('tailwindcss')],
  ['React Icons', await licence('react-icons', '\n---')],
  ['Ionicons, the icons in the app', `MIT License\n\nCopyright (c) 2015-present Ionic (http://ionic.io/)\n\n${mit}`],
];
await writeFile(`${OUT}/licenses.txt`, `Kharchly is copyright (c) 2026 Dibyanshu Anshumaan. All rights reserved.\nIt includes the open source software below, which keeps its own licences.\n${parts.map(([name, text]) => `\n${'='.repeat(60)}\n${name}\n${'='.repeat(60)}\n\n${text}\n`).join('')}`);

// Styles: Tailwind makes only the classes the app uses.
const words = new Set();
for (const f of await walk('src')) if (/\.tsx?$/.test(f)) for (const w of (await readFile(f, 'utf8')).split(/[\s"'`]+/)) words.add(w);
const css = await compile(await readFile('src/styles.css', 'utf8'), {
  base: 'src',
  loadStylesheet: async (id, base) => {
    const path = id === 'tailwindcss' ? require.resolve('tailwindcss/index.css') : join(base, id);
    return { path, base: dirname(path), content: await readFile(path, 'utf8') };
  },
});
const styles = await esbuild.transform(css.build([...words]), { loader: 'css', minify: true, target });
await writeFile(`${OUT}/app.css`, NOTICE + styles.code);

// App
await esbuild.build({
  entryPoints: ['src/main.tsx'], outfile: `${OUT}/app.js`, bundle: true, minify: true, format: 'esm', target, jsx: 'automatic', legalComments: 'none', banner: { js: NOTICE },
  define: { 'process.env.NODE_ENV': '"production"', __VERSION__: JSON.stringify(version), __CLOUD__: JSON.stringify(cloud) },
});
const html = (await readFile('src/index.html', 'utf8')).replace('<!--LAUNCH-->', launchTags).replace("default-src 'self';", `default-src 'self'; connect-src 'self' ${cloud};`);
await writeFile(`${OUT}/index.html`, html);

// Offline copy: any changed file gives a new version, and phones pick it up by themselves.
const files = (await walk(OUT)).filter((f) => !f.includes('/launch/') && !f.includes('/shots/')).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(await readFile(f));
const list = ['./', ...files.map((f) => f.slice(OUT.length + 1)).filter((f) => f !== 'index.html')];
await writeFile(`${OUT}/sw.js`, (await readFile('src/sw.js', 'utf8')).replace('__HASH__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(list)));
for (const f of ['app.js', 'app.css']) console.log(f, Math.round((await readFile(`${OUT}/${f}`)).length / 1024) + ' KB');
