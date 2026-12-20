import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';

// short commit id of this build, shown in connection reports (so we know which version each player ran)
let build = 'dev';
try { build = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { /* not a git checkout */ }
try { if (execSync('git status --porcelain -- src', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()) build += '+'; } catch (e) { /* ignore */ }

export default defineConfig({
  define: { __BUILD__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA ? process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : build) },
});
