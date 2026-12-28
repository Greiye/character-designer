// Ships the stylized look's asset folder with the library build.
import { cpSync } from 'node:fs';
cpSync('public/stylized', 'dist/stylized', { recursive: true });
