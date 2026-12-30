// Ships the asset folders of the stylized look and the backgrounds, and the license of Alice's parts, with the library build.
import { cpSync } from 'node:fs';
for (const folder of ['stylized', 'stage']) cpSync(`public/${folder}`, `dist/${folder}`, { recursive: true });
cpSync('src/content/alice/LICENSE.txt', 'dist/alice/LICENSE.txt');
