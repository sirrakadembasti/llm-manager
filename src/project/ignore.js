import fs from 'node:fs/promises';
import path from 'node:path';

// The scanned tree may hold a repository config nobody reviewed; never let it start a filesystem-monitor command
// or a transport (a partial clone's lazy fetch can run core.sshCommand or a remote's uploadpack).
export const GIT_SAFE = ['-c', 'core.fsmonitor=false', '-c', 'protocol.allow=never'];
export const gitEnv = () => ({ ...process.env, GIT_NO_LAZY_FETCH: '1' });

// Windows (libuv) looks for a bare command name in the working directory before PATH, so a `git.exe` or `git.com`
// inside the scanned tree would run. Resolve git from absolute PATH entries only; null means git is unavailable.
let resolvedGit = { path: undefined, command: null };
export async function gitCommand() {
  if (process.platform !== 'win32') return 'git';
  const searchPath = process.env.PATH || '';
  if (resolvedGit.path === searchPath) return resolvedGit.command;
  let command = null;
  search: for (const entry of searchPath.split(path.delimiter)) {
    const directory = entry.replace(/^"|"$/g, '');
    if (!path.isAbsolute(directory)) continue;
    for (const name of ['git.com', 'git.exe']) {
      const candidate = path.join(directory, name);
      if (
        await fs.stat(candidate).then(
          stat => stat.isFile(),
          () => false
        )
      ) {
        command = candidate;
        break search;
      }
    }
  }
  resolvedGit = { path: searchPath, command };
  return command;
}

export async function gitIgnoredPaths(root, paths, { signal } = {}) {
  signal?.throwIfAborted();
  const command = await gitCommand();
  if (!command) return null;
  const { spawn } = await import('node:child_process');
  return await new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, [...GIT_SAFE, 'check-ignore', '--no-index', '--stdin', '-z'], {
        cwd: root,
        env: gitEnv(),
        windowsHide: true,
        signal,
        stdio: ['pipe', 'pipe', 'ignore']
      });
    } catch {
      return resolve(null);
    }
    let output = '',
      bytes = 0;
    const timer = setTimeout(() => {
      child.kill();
      resolve(null);
    }, 5000);
    child.stdout.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > 8 * 1024 * 1024) child.kill();
      else output += chunk.toString();
    });
    child.stdin.on('error', () => {});
    child.once('error', error => {
      clearTimeout(timer);
      if (error.name === 'AbortError') reject(error);
      else resolve(null);
    });
    child.once('close', code => {
      clearTimeout(timer);
      resolve(
        (code === 0 || code === 1) && bytes <= 8 * 1024 * 1024 ? new Set(output.split('\0').filter(Boolean)) : null
      );
    });
    child.stdin.end(paths.join('\0') + '\0');
  });
}

function glob(pattern) {
  let result = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*' && pattern[i + 1] === '*') {
      result += pattern[i + 2] === '/' ? '(?:.*/)?' : '.*';
      i++;
      if (pattern[i + 1] === '/') i++;
    } else if (c === '*') result += '[^/]*';
    else if (c === '?') result += '[^/]';
    else if (c === '[' && pattern.indexOf(']', i + 1) > i + 1) {
      const end = pattern.indexOf(']', i + 1);
      let members = pattern.slice(i + 1, end);
      if (members.startsWith('!')) members = '^' + members.slice(1);
      result += '[' + members.replace(/\\/g, '\\\\') + ']';
      i = end;
    } else result += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(result);
}

// Conservatively apply directory-local ignore files even when Git is unavailable.
// Git's own traversal remains authoritative when the source is a working tree.
export async function isProjectIgnored(root, relativePath, { git = true, signal } = {}) {
  signal?.throwIfAborted();
  if (git) {
    const ignored = await gitIgnoredPaths(root, [relativePath], { signal });
    if (ignored) return ignored.has(relativePath);
  }
  const parts = relativePath.split('/');
  let ignored = false;
  for (let depth = 0; depth < parts.length; depth++) {
    const directory = path.join(root, ...parts.slice(0, depth));
    const ignoreFile = path.join(directory, '.gitignore');
    const stat = await fs.lstat(ignoreFile).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink() || stat.size > 64 * 1024) continue;
    const content = await fs.readFile(ignoreFile, 'utf8');
    const suffix = parts.slice(depth).join('/');
    for (let line of content.split(/\r?\n/)) {
      line = line.trim();
      if (!line || line.startsWith('#')) continue;
      const negate = line.startsWith('!');
      if (negate) line = line.slice(1);
      const anchored = line.startsWith('/');
      if (anchored) line = line.slice(1);
      if (line.endsWith('/')) line = line.slice(0, -1);
      if (!line) continue;
      const prefix = anchored || line.includes('/') ? '^' : '(?:^|/)';
      if (new RegExp(prefix + glob(line).source + '(?:/|$)').test(suffix)) ignored = !negate;
    }
    if (ignored && depth < parts.length - 1) return true;
  }
  return ignored;
}
