[English](README.md) | [简体中文](README.zh-CN.md)

# PaperLoop

在浏览器里边读边记，把论文、图片和笔记存入 Zotero。也可以把论文链接交给本机 Agent，让它按分类收藏并下载全文。

## 本次更新

浏览器扩展 **0.3.46** · Zotero 插件 **0.5.14**

- 配对常用浏览器后，把知网或 ScienceDirect 论文链接交给本机 Agent，即可提取题录并保存到指定的 Zotero 分类。
- Agent 会自动下载可访问的 PDF。已有文献缺少全文时，会补存到原条目。
- 遇到机构登录或网站验证时，任务会暂停。在浏览器完成验证后，让 Agent 继续即可。

[更新说明](docs/releases/v0.3.46.md) · [Agent 使用指南](cli/Agent-使用说明.txt) · [提供给本机 Agent 的操作说明](cli/给Agent的操作说明.txt)

## 下载与安装

1. 下载[完整分享包](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.46/PaperLoop-0.3.46-Share.zip)（含 Agent 脚本与说明），也可以分别下载[浏览器扩展 0.3.46](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.46/PaperLoop-Browser-Extension-0.3.46.zip)和 [Zotero 插件 0.5.14](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.46/PaperLoop-for-Zotero-0.5.14.xpi)。
2. 在 Zotero 插件管理器中从文件安装 XPI，重启 Zotero。
3. 从完整分享包中找到 `browser-extension` 文件夹，或解压单独下载的浏览器 ZIP。进入 Edge/Chrome 扩展管理页，开启开发者模式，加载包含 `manifest.json` 的文件夹。

已有 PaperLoop？保留原浏览器扩展目录，用新版文件覆盖后重新加载扩展，并刷新网页。Zotero 插件若不是 0.5.14，请一并更新。

[安装与更新指南](docs/INSTALLATION.md) · [最新发布](https://github.com/jinkeguo/PaperLoop/releases/latest)

### 用 Agent 收藏第一篇论文

在 Zotero 里选中分类，点击 **Agent → 开始配对**。打开普通网页的 PaperLoop 侧栏，点击 **Agent · 未开启**，粘贴配对码并开启。把完整分享包中的 `给Agent的操作说明.txt` 和论文详情链接交给能在本机运行 PowerShell 的 Agent。

> 请把这篇论文存入「综述选材」，下载可访问的 PDF，并告诉我全文是否已经入库。

## 界面预览

在 Zotero 文献列表中查看 Agent 任务、筛选 Word 引文、拖动调整顺序。以下预览使用示例文献。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/paperloop-0.5.14-workbench-dark.png">
  <img src="docs/assets/paperloop-0.5.14-workbench-light.png" width="790" alt="PaperLoop 的 Agent 任务概览与文献编排">
</picture>

奶牛猫主题的浏览器实际界面截图，使用独立演示内容。

| 浅色主题 | 深色主题 | 图片收藏 |
| --- | --- | --- |
| ![PaperLoop 浅色主题阅读笔记](docs/assets/paperloop-0.3.35-cowcat-light.png) | ![PaperLoop 深色主题阅读笔记](docs/assets/paperloop-0.3.35-cowcat-dark.png) | ![PaperLoop 多图收藏界面](docs/assets/paperloop-0.3.35-cowcat-gallery.png) |

## 源码与开发

- [`cli/`](cli) 提供本机 Agent 收藏和文献编排命令。
- [`browser-extension/`](browser-extension)：当前可直接加载的浏览器代码和本地素材，版本 0.3.46。
- [`zotero-plugin/`](zotero-plugin)：当前 Zotero 插件源码，版本 0.5.14。
- [构建与测试](docs/BUILD_AND_TEST.md)：本次版本的打包方法与回归检查。
- 原有 `src/`、`lib/`、`paperloop-zotero-bridge/` 和上游构建脚本作为 0.3.11 历史开发基线保留，不是当前版本的发布入口。

## 文档

- [更新记录](CHANGELOG.md)
- [致谢](docs/CREDITS.md)
- [隐私说明](docs/PRIVACY.md)
- [原架构说明](docs/ARCHITECTURE.md)
- [参与贡献](CONTRIBUTING.md)
- [早期 0.3.11 工作流演示](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.11/PaperLoop-0.3.11-demo.mp4)

## 关于

PaperLoop 基于 [Zotero Connector](https://github.com/zotero/zotero-connectors) 独立维护，并非 Zotero 官方产品。提供的 Translator 和提取流程保持不变；网页采集与全文获取取决于站点支持和访问权限。

Edge 回归检查见[构建与测试](docs/BUILD_AND_TEST.md)，Zotero 7–10 实测版本与范围见[兼容性记录](docs/COMPATIBILITY.md)。

代码按 AGPLv3 发布，详见 [COPYING](COPYING) 和 [NOTICE.md](NOTICE.md)。主题图片的来源及独立许可见 [SOURCES.md](browser-extension/images/paperloop-themes/SOURCES.md)。
