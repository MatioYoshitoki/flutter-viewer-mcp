/**
 * Flutter Preview Manager —— 适配 Kimi 插件模型
 *
 * 核心变化（对比 MCP 版本）：
 *   - 不再常驻，每次调用独立生命周期
 *   - HTTP Server 使用随机端口，避免冲突
 *   - 截图完成后自动关闭 Browser 和 HTTP Server
 */

import http from 'http';
import { execSync } from 'child_process';
import { resolve, basename, join, extname } from 'path';
import { existsSync, statSync, readFileSync } from 'fs';

/* ─── MIME 类型 ─── */

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.map': 'application/json',
};

/* ─── 路径辅助 ─── */

export function getFlutterBuildDir(cwd: string): string {
  return resolve(cwd, 'flutter_preview', 'build', 'web');
}

export function getSubdomain(cwd: string): string {
  const name = basename(resolve(cwd)).replace(/^flutter-/, '');
  const slug = name.replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();
  return slug || 'default';
}

/* ─── 构建辅助 ─── */

function needsRebuild(cwd: string, buildDir: string): boolean {
  if (!existsSync(buildDir)) return true;

  const libDir = resolve(cwd, 'lib');
  const flutterPreviewLib = resolve(cwd, 'flutter_preview', 'lib');
  const buildTime = statSync(buildDir).mtimeMs;

  const checkDir = (dir: string): boolean => {
    if (!existsSync(dir)) return false;
    const entries = require('fs').readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (checkDir(fullPath)) return true;
      } else {
        try {
          if (statSync(fullPath).mtimeMs > buildTime) return true;
        } catch { /* ignore */ }
      }
    }
    return false;
  };

  return checkDir(libDir) || checkDir(flutterPreviewLib);
}

export function buildFlutterWeb(cwd: string): void {
  const flutterPreviewDir = resolve(cwd, 'flutter_preview');
  if (!existsSync(flutterPreviewDir)) {
    throw new Error(
      `flutter_preview 目录不存在: ${flutterPreviewDir}\n` +
        `请先运行: cp -r <plugin>/flutter_preview_template/flutter_preview ./`
    );
  }

  console.error(`[Flutter] 正在构建 ${cwd} 的 Flutter Web...`);
  try {
    execSync('flutter build web --release', {
      cwd: flutterPreviewDir,
      encoding: 'utf-8',
      stdio: 'inherit',
    });
    console.error(`[Flutter] 构建完成`);
  } catch (err: any) {
    throw new Error(`Flutter Web 构建失败: ${err.message}`);
  }
}

/* ─── 静态文件服务 ─── */

function serveFlutterStatic(
  slug: string,
  buildDir: string,
  reqPath: string,
  res: http.ServerResponse
): boolean {
  const prefix = `/flutter/${slug}/`;
  let relativePath = reqPath;
  if (relativePath.startsWith(prefix)) {
    relativePath = relativePath.slice(prefix.length);
  }
  if (!relativePath || relativePath.endsWith('/')) {
    relativePath = 'index.html';
  }

  if (relativePath.includes('..')) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return true;
  }

  const filePath = join(buildDir, relativePath);
  let targetPath = filePath;
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    targetPath = join(buildDir, 'index.html');
  }

  if (!existsSync(targetPath)) return false;

  let content: Buffer;
  try {
    content = readFileSync(targetPath);
  } catch {
    return false;
  }

  if (targetPath.endsWith('index.html')) {
    let html = content.toString('utf-8');
    html = html.replace(
      /<base\s+href="[^"]*"/,
      `<base href="/flutter/${slug}/"`
    );
    content = Buffer.from(html, 'utf-8');
  }

  const ext = extname(targetPath);
  const mime = MIME_TYPES[ext] || 'application/octet-stream';

  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': content.length,
  });
  res.end(content);
  return true;
}

/* ─── HTTP Server ─── */

export interface FlutterPreviewServer {
  port: number;
  url: string;
  close: () => Promise<void>;
}

/**
 * 启动一个独立的 HTTP Server（随机端口），服务指定 worktree 的 Flutter Web
 */
export async function startFlutterPreviewServer(
  cwd: string
): Promise<FlutterPreviewServer> {
  const resolved = resolve(cwd);
  const slug = getSubdomain(resolved);
  const buildDir = getFlutterBuildDir(resolved);

  // 检查/触发构建
  if (needsRebuild(resolved, buildDir)) {
    buildFlutterWeb(resolved);
  }

  if (!existsSync(buildDir)) {
    throw new Error(
      `Flutter Web 构建产物不存在: ${buildDir}\n` +
        `请先运行: cd flutter_preview && flutter build web`
    );
  }

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = req.url || '/';
      const served = serveFlutterStatic(slug, buildDir, url, res);
      if (!served) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      }
    });

    server.once('error', reject);

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const url = `http://127.0.0.1:${port}/flutter/${slug}/`;

      console.error(`[Flutter Preview] Server started on port ${port}`);

      resolve({
        port,
        url,
        close: () =>
          new Promise((res) => {
            server.close(() => {
              console.error(`[Flutter Preview] Server on port ${port} closed`);
              res();
            });
          }),
      });
    });
  });
}
