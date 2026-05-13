// Flutter Web MCP 预览入口
//
// 职责：
//   1. 解析 URL 参数（widget 名称 + 初始 props）
//   2. 从 widget_registry 查找对应 WidgetBuilder
//   3. 渲染 widget，支持 postMessage 热更新 props
//   4. 渲染完成后向 parent 发送 ready 信号
//
// 用法：
//   http://localhost:<port>/flutter/<slug>/?widget=MyButton&props={"label":"Hello"}

import 'dart:convert';
import 'dart:html' as html;

import 'package:flutter/material.dart';

import 'widget_registry.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();

  final uri = Uri.parse(html.window.location.href);
  final widgetName = uri.queryParameters['widget'];
  final propsJson = uri.queryParameters['props'];

  Map<String, dynamic> initialProps = {};
  if (propsJson != null && propsJson.isNotEmpty) {
    try {
      initialProps = jsonDecode(propsJson) as Map<String, dynamic>;
    } catch (e) {
      // ignore: avoid_print
      print('Failed to parse props: $e');
    }
  }

  runApp(PreviewApp(
    widgetName: widgetName,
    initialProps: initialProps,
  ));
}

class PreviewApp extends StatefulWidget {
  final String? widgetName;
  final Map<String, dynamic> initialProps;

  const PreviewApp({
    super.key,
    this.widgetName,
    required this.initialProps,
  });

  @override
  State<PreviewApp> createState() => _PreviewAppState();
}

class _PreviewAppState extends State<PreviewApp> {
  late Map<String, dynamic> _props;
  late final html.EventListener _messageHandler;

  @override
  void initState() {
    super.initState();
    _props = Map<String, dynamic>.from(widget.initialProps);

    // 注册 postMessage 监听，支持运行时更新 props
    _messageHandler = (html.Event event) {
      final msgEvent = event as html.MessageEvent;
      final data = msgEvent.data;
      if (data is! String) return;

      try {
        final message = jsonDecode(data) as Map<String, dynamic>;
        if (message['type'] == 'updateProps') {
          final newProps = message['props'] as Map<String, dynamic>?;
          if (newProps != null) {
            setState(() {
              _props = Map<String, dynamic>.from(newProps);
            });
          }
        }
      } catch (e) {
        // ignore: avoid_print
        print('Failed to handle postMessage: $e');
      }
    };

    html.window.addEventListener('message', _messageHandler);

    // 首次帧绘制完成后通知 parent
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _notifyReady();
    });
  }

  @override
  void dispose() {
    html.window.removeEventListener('message', _messageHandler);
    super.dispose();
  }

  void _notifyReady() {
    try {
      html.window.parent?.postMessage(
        jsonEncode({'type': 'ready'}),
        '*',
      );
      // 同时设置全局标志，供 Playwright 检测
      html.window.document.body?.setAttribute('data-flutter-ready', 'true');
      (html.window as dynamic).__FLUTTER_WEB_READY = true;
    } catch (e) {
      // ignore: avoid_print
      print('Failed to notify ready: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final builder = widget.widgetName != null
        ? widgetRegistry[widget.widgetName]
        : null;

    if (builder == null) {
      return _buildError(
        widget.widgetName == null
            ? 'Missing "widget" query parameter'
            : 'Widget "${widget.widgetName}" not found in registry. '
                'Available: ${widgetRegistry.keys.join(", ")}',
      );
    }

    return MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Center(
          child: builder(_props),
        ),
      ),
    );
  }

  Widget _buildError(String message) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.error_outline, color: Colors.red, size: 48),
                const SizedBox(height: 16),
                Text(
                  'Flutter Preview Error',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 8),
                Text(
                  message,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.red),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
