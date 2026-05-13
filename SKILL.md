# Flutter MCP Preview 插件

为 Kimi Code CLI 提供 Flutter 组件预览与截图能力。

## 设计理念

仿照 `vite-server-manager`（games 项目）：
- **单端口多 worktree**：统一 HTTP 入口，按 URL 路径路由
- **按需创建/复用**：惰性构建 Flutter Web，缓存构建产物
- **base href 动态修正**：子路径下自动修正资源加载路径
- **自动扫描**：无需手动维护 widget 注册表，Agent 写完后直接截图

## 安装

```bash
kimi plugin install /path/to/flutter-mcp-preview-plugin
```

## 使用方式

### 1. 在 Flutter 项目中初始化预览入口

```bash
cd my_flutter_app
cp -r /path/to/flutter-mcp-preview-plugin/flutter_preview_template/flutter_preview ./
```

### 2. Agent 写 Dart 代码 → 直接截图

Agent 产出新的 Dart widget 后，**直接调用 `preview_flutter_widget`** 即可：

```json
{
  "cwd": "/path/to/my_flutter_app",
  "widget": "MyNewButton",
  "props": { "label": "Hello" }
}
```

**无需手动写配置文件**。如果 `widget_registry.dart` 中找不到 `MyNewButton`，插件会自动：
1. 扫描 `lib/` 下的所有 `.dart` 文件
2. 提取 `StatelessWidget` / `StatefulWidget` 类
3. 重新生成 `widget_preview/lib/widget_registry.dart`
4. 重新执行 `flutter build web`
5. 截图并返回

### 3. 显式扫描（可选）

如果 Agent 想先确认扫描结果，可以显式调用：

```json
{ "cwd": "/path/to/my_flutter_app" }
```

返回扫描到的 widget 列表和参数信息。

## 首次构建

首次调用前，确保 `flutter` 命令可用：

```bash
cd my_flutter_app/flutter_preview
flutter build web --release
```

之后插件会自动检测源码变更并增量构建。

## 限制

- 扫描器通过正则提取 widget 参数，复杂泛型或嵌套类型可能识别不准确
- `flutter build web` 首次可能需要 30-60 秒
- 建议使用 HTML renderer：`flutter build web --web-renderer html`
