import { defineConfig } from 'vite';

// BASE_PATH lets the same build run at a domain root (Vercel) or under /closet/ (GitHub Pages).
export default defineConfig({ base: process.env.BASE_PATH || '/' });
