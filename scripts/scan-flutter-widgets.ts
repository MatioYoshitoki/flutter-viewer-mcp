#!/usr/bin/env tsx
/**
 * scan_flutter_widgets —— Kimi 插件工具脚本
 *
 * 自动扫描 Flutter 项目的 lib/ 目录，提取 StatelessWidget / StatefulWidget，
 * 生成 flutter_preview/lib/widget_registry.dart。
 */

import * as readline from 'readline';
import { scanFlutterWidgets } from '../src/utils/scan-widgets.js';

async function main(): Promise<void> {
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

  let args: { cwd: string };
  try {
    args = JSON.parse(input);
  } catch {
    console.log(JSON.stringify({ success: false, error: 'Invalid JSON input' }));
    process.exit(1);
  }

  if (!args.cwd) {
    console.log(
      JSON.stringify({ success: false, error: 'Missing required parameter: cwd' })
    );
    process.exit(1);
  }

  try {
    const { widgets, outputPath } = scanFlutterWidgets(args.cwd);

    console.log(
      JSON.stringify(
        {
          success: true,
          widgets_found: widgets.length,
          output_path: outputPath,
          widgets: widgets.map((w) => ({
            name: w.name,
            file: w.filePath,
            params: w.params.map((p) => ({
              name: p.name,
              type: p.type,
              required: p.required,
            })),
          })),
        },
        null,
        2
      )
    );
  } catch (err: any) {
    console.log(
      JSON.stringify({
        success: false,
        error: err.message || 'Scan failed',
      })
    );
    process.exit(1);
  }
}

main();
