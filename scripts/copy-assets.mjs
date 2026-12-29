// Ships the asset folders of the stylized look and the backgrounds with the library build.
import { cpSync } from 'node:fs';
for (const folder of ['stylized', 'stage']) cpSync(`public/${folder}`, `dist/${folder}`, { recursive: true });
