// Production build of the API (BACKEND.md §12): one ESM file per entry point in dist/.
// Workspace packages (@evully/domain, @evully/contracts) are TypeScript sources and are
// bundled in; npm dependencies stay external and come from `npm ci --omit=dev`.
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const external = Object.keys(pkg.dependencies).flatMap((name) => [name, `${name}/*`]);

await build({
  entryPoints: { main: 'src/main.ts', migrate: 'src/database/migrate.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  // NestJS decorators (experimentalDecorators); injection is explicit, so no metadata.
  tsconfig: 'tsconfig.json',
  external,
  logLevel: 'info',
});
