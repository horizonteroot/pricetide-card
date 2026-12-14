// Builds dist/: the core card plus one self-contained file per lazy chunk.
// Every file is its own library build, so no chunk can import the core file.
import { build } from 'vite';
import { rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const entries = [
  ['src/pricetide-card.ts', 'pricetide-card.js'],
  ['src/chunks/detail.ts', 'pricetide-detail.js'],
  ['src/chunks/heatmap.ts', 'pricetide-heatmap.js'],
  ['src/chunks/dial.ts', 'pricetide-dial.js'],
  ['src/chunks/editor.ts', 'pricetide-editor.js'],
];

rmSync('dist', { recursive: true, force: true });

// Stylesheets are plain template strings in src/**/styles*.ts and chunk
// "css" modules: strip the whitespace at build time.
const minifyCss = {
  name: 'pricetide-minify-css',
  transform(code, id) {
    if (!/styles?\.ts$/.test(id)) return null;
    return code.replace(
      /`([^`]*)`/g,
      (_, css) =>
        '`' +
        css
          .replace(/\/\*[^]*?\*\//g, '')
          .replace(/\s+/g, ' ')
          .replace(/\s*([{}:;,>])\s*/g, '$1')
          .replace(/;}/g, '}')
          .trim() +
        '`',
    );
  },
};

for (const [entry, file] of entries) {
  if (!existsSync(entry)) continue;
  await build({
    configFile: false,
    logLevel: 'warn',
    json: { namedExports: true, stringify: false },
    plugins: [minifyCss],
    build: {
      target: ['chrome90', 'safari14'],
      outDir: 'dist',
      emptyOutDir: false,
      sourcemap: false,
      minify: 'terser',
      modulePreload: false,
      reportCompressedSize: false,
      terserOptions: {
        ecma: 2019,
        module: true,
        compress: { passes: 3, unsafe_arrows: true },
        mangle: { properties: { regex: /^_[a-z]/ } },
        format: { comments: false },
      },
      lib: { entry, formats: ['es'] },
      rollupOptions: {
        output: { entryFileNames: file, codeSplitting: false },
      },
    },
  });
  // After minification the only raw newlines left are inside lit templates,
  // where whitespace between tags is not significant in this code base.
  const out = `dist/${file}`;
  writeFileSync(
    out,
    readFileSync(out, 'utf8')
      .replace(/>\n\s*</g, '><')
      .replace(/\n\s*/g, ' ')
      .trim() + '\n',
  );
}
