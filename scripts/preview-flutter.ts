#!/usr/bin/env tsx
/**
 * preview_flutter_widget —— Kimi 插件工具脚本
 *
 * 从 stdin 接收 JSON 参数，stdout 输出 JSON 结果。
 * 自动扫描 fallback：如果 widget_registry.dart 中找不到目标 widget，
 * 会自动重新扫描 lib/ 并重新构建 Flutter Web。
 */

import * as readline from 'readline';
import { unlinkSync, existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { startFlutterPreviewServer, buildFlutterWeb } from '../src/flutter-preview-manager.js';
import { scanFlutterWidgets } from '../src/utils/scan-widgets.js';
import { screenshotFlutter, extractPageInfo } from '../src/utils/screenshot.js';

interface Args {
  cwd: string;
  widget: string;
  props?: Record<string, unknown>;
  viewport?: { width?: number; height?: number };
  extract_info?: boolean;
}

function buildPreviewUrl(
  baseUrl: string,
  widget: string,
  props?: Record<string, unknown>
): string {
  const url = new URL(baseUrl);
  url.searchParams.set('widget', widget);
  if (props && Object.keys(props).length > 0) {
    url.searchParams.set('props', JSON.stringify(props));
  }
  return url.toString();
}

/** 检查 widget_registry.dart 中是否包含指定 widget */
function isWidgetRegistered(cwd: string, widgetName: string): boolean {
  const registryPath = resolve(cwd, 'flutter_preview', 'lib', 'widget_registry.dart');
  if (!existsSync(registryPath)) return false;
  try {
    const content = readFileSync(registryPath, 'utf-8');
    return new RegExp(`['"']${widgetName}['"']:\\s*\\(props\\)`).test(content);
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  // ── 1. 从 stdin 读取参数 ──
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false,
  });

  let input = '';
  rl.on('line', (line) => {
    input += line;
  });

  await new Promise<void>((resolve) => {
    rl.on('close', resolve);
  });

  let args: Args;
  try {
    args = JSON.parse(input);
  } catch {
    console.log(JSON.stringify({ success: false, error: 'Invalid JSON input' }));
    process.exit(1);
  }

  if (!args.cwd || !args.widget) {
    console.log(
      JSON.stringify({
        success: false,
        error: 'Missing required parameters: cwd, widget',
      })
    );
    process.exit(1);
  }

  let server: Awaited<ReturnType<typeof startFlutterPreviewServer>> | null = null;

  try {
    // ── 2. 自动扫描 fallback ──
    if (!isWidgetRegistered(args.cwd, args.widget)) {
      console.error(`[Flutter Preview] Widget "${args.widget}" 未注册，自动扫描中...`);
      const { widgets } = scanFlutterWidgets(args.cwd);
      console.error(`[Flutter Preview] 扫描完成，发现 ${widgets.length} 个 widget`);

      // 扫描后重新构建 Flutter Web
      buildFlutterWeb(args.cwd);
    }

    // ── 3. 启动 Flutter Web 预览 Server ──
    server = await startFlutterPreviewServer(args.cwd);

    // ── 4. 构建完整 URL ──
    const url = buildPreviewUrl(server.url, args.widget, args.props);

    // ── 5. 截图 ──
    const result = await screenshotFlutter({
      url,
      width: args.viewport?.width,
      height: args.viewport?.height,
      keepPage: args.extract_info,
    });

    // ── 6. 组装响应 ──
    const response: Record<string, unknown> = {
      success: true,
      image_base64: `data:image/png;base64,${result.buffer.toString('base64')}`,
      image_path: result.imagePath,
      width: result.width,
      height: result.height,
      metadata: {
        widget_name: args.widget,
        cwd: args.cwd,
        preview_url: url,
      },
    };

    // ── 7. 提取页面结构信息 ──
    if (args.extract_info && result.page) {
      const info = await extractPageInfo(result.page);
      await result.page.close();

      response.page_info = {
        title: info.title,
        url: info.url,
        canvas_count: info.canvasCount,
        canvas_infos: info.canvasInfos,
        text_content: info.textContent,
        element_counts: {
          images: info.imageCount,
          links: info.linkCount,
          buttons: info.buttonCount,
          inputs: info.inputCount,
        },
      };
    }

    console.log(JSON.stringify(response));

    // ── 8. 清理 ──
    try {
      unlinkSync(result.imagePath);
    } catch { /* ignore */ }
  } catch (err: any) {
    console.log(
      JSON.stringify({
        success: false,
        error: err.message || 'Unknown error',
        stage: err.stage || 'unknown',
      })
    );
    process.exit(1);
  } finally {
    if (server) {
      await server.close().catch(() => {});
    }
  }
}

main();
