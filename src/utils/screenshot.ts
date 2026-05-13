/**
 * Flutter Web 截图工具 —— 适配 Kimi 插件模型（一次性生命周期）
 */

import { chromium, type Browser, type Page } from 'playwright';

export interface ScreenshotResult {
  buffer: Buffer;
  imagePath: string;
  width: number;
  height: number;
  page?: Page;
}

export interface ScreenshotFlutterOptions {
  url: string;
  width?: number;
  height?: number;
  keepPage?: boolean;
}

/**
 * 截图 Flutter Web 页面
 */
export async function screenshotFlutter(
  options: ScreenshotFlutterOptions
): Promise<ScreenshotResult> {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--disable-gpu',
    ],
  });

  const context = await browser.newContext({
    viewport: {
      width: options.width ?? 390,
      height: options.height ?? 844,
    },
    deviceScaleFactor: 2,
  });

  const page = await context.newPage();

  try {
    await page.goto(options.url, { waitUntil: 'networkidle' });

    // 等待 Flutter Web 渲染完成
    // 策略 1: 全局标志
    // 策略 2: 固定延时兜底
    try {
      await page.waitForFunction(
        () => (window as any).__FLUTTER_WEB_READY === true,
        { timeout: 5000 }
      );
    } catch {
      await page.waitForTimeout(2000);
    }

    const buffer = await page.screenshot({ type: 'png', fullPage: false });
    const imagePath = `/tmp/flutter-preview-${Date.now()}.png`;
    require('fs').writeFileSync(imagePath, buffer);

    const result: ScreenshotResult = {
      buffer,
      imagePath,
      width: options.width ?? 390,
      height: options.height ?? 844,
      page: options.keepPage ? page : undefined,
    };

    // 如果不需要保留 page，立即关闭 browser
    if (!options.keepPage) {
      await page.close();
      await context.close();
      await browser.close();
    }

    return result;
  } catch (err) {
    await page.close();
    await context.close();
    await browser.close();
    throw err;
  }
}

/**
 * 提取页面结构信息
 */
export async function extractPageInfo(page: Page) {
  return page.evaluate(() => {
    const canvases = Array.from(document.querySelectorAll('canvas'));
    const images = Array.from(document.querySelectorAll('img'));
    const buttons = Array.from(
      document.querySelectorAll('button, [role="button"]')
    );
    const inputs = Array.from(
      document.querySelectorAll('input, textarea, select')
    );

    return {
      title: document.title,
      url: window.location.href,
      canvasCount: canvases.length,
      canvasInfos: canvases.map((c) => {
        const rect = c.getBoundingClientRect();
        return {
          width: c.width,
          height: c.height,
          visible: rect.width > 0 && rect.height > 0,
          bounds: {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          },
        };
      }),
      textContent: Array.from(document.querySelectorAll('*'))
        .map((el) => el.textContent?.trim())
        .filter(Boolean) as string[],
      imageCount: images.length,
      linkCount: document.querySelectorAll('a').length,
      buttonCount: buttons.length,
      inputCount: inputs.length,
    };
  });
}
