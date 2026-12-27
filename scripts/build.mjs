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

// Icons: only the shapes, drawn once here instead of every time on the phone.
const icons = {
  name: 'icons',
  setup(build) {
    build.onResolve({ filter: /^react-icons\/io5$/ }, () => ({ path: 'io5', namespace: 'icons' }));
    build.onLoad({ filter: /.*/, namespace: 'icons' }, async () => {
      const all = require('react-icons/io5'), { createElement } = require('react'), { renderToStaticMarkup } = require('react-dom/server');
      const lines = [...words].flatMap((w) => w.match(/\bIo[A-Z]\w+/g) ?? []).filter((n, i, list) => all[n] && list.indexOf(n) === i).sort().map((n) => {
        const [, start, shapes] = /^(<svg[^>]*>)(.*)<\/svg>$/s.exec(renderToStaticMarkup(createElement(all[n])));
        if (!start.includes('viewBox="0 0 512 512"') || !start.includes('stroke-width="0"')) throw new Error(`${n} is drawn differently from the others`);
        return `export const ${n} = icon(${JSON.stringify(shapes.replace(/><\/(path|circle|rect|ellipse|line|polyline|polygon)>/g, '/>'))});`;
      });
      return { contents: `import { icon } from './src/ui/svg.ts';\n${lines.join('\n')}`, resolveDir: process.cwd() };
    });
  },
};

// App
await esbuild.build({
  plugins: [icons],
  entryPoints: ['src/main.tsx'], outfile: `${OUT}/app.js`, bundle: true, minify: !process.env.PLAIN, format: 'esm', target, jsx: 'automatic', legalComments: 'none', banner: { js: NOTICE },
  define: { 'process.env.NODE_ENV': '"production"', __VERSION__: JSON.stringify(version), __CLOUD__: JSON.stringify(cloud) },
});
const html = (await readFile('src/index.html', 'utf8')).replace('<!--LAUNCH-->', launchTags).replace("default-src 'self';", `default-src 'self'; connect-src 'self' ${cloud};`);
await writeFile(`${OUT}/index.html`, html);

// Offline copy: any changed file gives a new version, and phones pick it up by themselves.
const files = (await walk(OUT)).filter((f) => !f.includes('/launch/') && !f.includes('/shots/')).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(await readFile(f));
// Only what the app itself opens. The phone fetches its big icons once, while installing, so they needn't be downloaded and kept here too.
const UNUSED = ['index.html', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png', 'shortcut-add.png', 'licenses.txt'];
const list = ['./', ...files.map((f) => f.slice(OUT.length + 1)).filter((f) => !UNUSED.includes(f))];
await writeFile(`${OUT}/sw.js`, (await readFile('src/sw.js', 'utf8')).replace('__HASH__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(list)));
for (const f of ['app.js', 'app.css']) console.log(f, Math.round((await readFile(`${OUT}/${f}`)).length / 1024) + ' KB');
