// Ships the realistic look's asset folder with the library build.
import { cpSync } from 'node:fs';
cpSync('public/realistic', 'dist/realistic', { recursive: true });
