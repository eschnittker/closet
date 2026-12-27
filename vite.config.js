import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';

// A short build id shown under Settings > About: the commit and the build date. No user data.
let sha = (process.env.GITHUB_SHA || '').slice(0, 7);
try { sha ||= execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {}
const build = `${sha || 'local'} · ${new Date().toISOString().slice(0, 10)}`;

// BASE_PATH lets the same build run at a domain root (Vercel) or under /closet/ (GitHub Pages).
export default defineConfig({ base: process.env.BASE_PATH || '/', define: { __BUILD__: JSON.stringify(build) } });
