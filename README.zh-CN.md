[English](README.md) | [简体中文](README.zh-CN.md)

# PaperLoop

在浏览器里边读边记，把论文、图片和笔记存入 Zotero。也可以把论文链接交给本机 Agent，让它按分类收藏并下载全文。

## 本次更新

浏览器扩展 **0.3.47** · Zotero 插件 **0.5.15**

把论文链接交给 AI Agent，PaperLoop 会在浏览器中提取题录，将可获取的 PDF 存入指定分类。打开 Agent 菜单，就能看到哪些论文已保存全文。

在 Zotero 里连接一次，可选择记住浏览器。分类可以单独开关，浏览器侧栏和 Zotero 菜单都能切换中英文。

[更新说明](docs/releases/v0.3.47.md) · [Agent 使用指南](cli/Agent-使用说明.txt) · [交给 Agent 的操作说明](cli/给Agent的操作说明.txt) · [Agent 技能包](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.47/PaperLoop-0.3.47-Agent.zip)

## 下载与安装

1. 下载[完整分享包](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.47/PaperLoop-0.3.47-Share.zip)（含 Agent 脚本与说明），也可以分别下载[浏览器扩展 0.3.47](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.47/PaperLoop-Browser-Extension-0.3.47.zip)和 [Zotero 插件 0.5.15](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.47/PaperLoop-for-Zotero-0.5.15.xpi)。
2. 在 Zotero 插件管理器中从文件安装 XPI，重启 Zotero。
3. 从完整分享包中找到 `browser-extension` 文件夹，或解压单独下载的浏览器 ZIP。进入 Edge/Chrome 扩展管理页，开启开发者模式，加载包含 `manifest.json` 的文件夹。

已有 PaperLoop？保留原浏览器扩展目录，用新版文件覆盖后重新加载扩展，并刷新网页。Zotero 插件若不是 0.5.15，请一并更新。

[安装与更新指南](docs/INSTALLATION.md) · [最新发布](https://github.com/jinkeguo/PaperLoop/releases/latest)

### 用 Agent 收藏第一篇论文

1. 打开已登录机构账号的浏览器，在 Zotero 的 **Agent 菜单** 选好分类，点击 **连接 Edge** 或 **连接 Chrome**。默认仅本次使用。常用电脑可以选 **记住浏览器**。
2. 将论文详情链接和分享包里的 [操作说明](cli/给Agent的操作说明.txt) 交给能在本机运行 PowerShell 的 Agent。例如

   > 把这篇论文存入「综述选材」，下载可访问的 PDF，告诉我题录和全文是否都已入库。

3. 在 Zotero 或浏览器侧栏的 **Agent 菜单** 查看结果。若网站要求登录或验证，在浏览器完成后让 Agent 继续原任务。

## 界面预览

下图记录了本机 Agent 从 arXiv 收藏两篇论文的实际过程。打开 Zotero 条目，可以看到下载的 PDF 与网页快照。

<img src="docs/assets/agent-0347-article.png" width="810" alt="Edge 中的论文详情和 PaperLoop 侧栏">

<p>
  <img src="docs/assets/agent-0347-browser.png" width="240" alt="浏览器菜单显示两篇文献已有全文">
  <img src="docs/assets/agent-0347-running.png" width="550" alt="Zotero 显示 Agent 的提取进度">
</p>

<img src="docs/assets/agent-0347-library.png" width="810" alt="Zotero 文库中的 PDF 和快照">

[测试记录](docs/validation/v0.3.47.md) · [截图来源](docs/assets/SCREENSHOTS.md)

### 奶牛猫主题

| 浅色主题 | 深色主题 | 图片收藏 |
| --- | --- | --- |
| ![PaperLoop 浅色主题阅读笔记](docs/assets/paperloop-0.3.35-cowcat-light.png) | ![PaperLoop 深色主题阅读笔记](docs/assets/paperloop-0.3.35-cowcat-dark.png) | ![PaperLoop 多图收藏界面](docs/assets/paperloop-0.3.35-cowcat-gallery.png) |

## 源码与开发

- [`cli/`](cli) 提供本机 Agent 收藏和文献编排命令。
- [`browser-extension/`](browser-extension)：当前可直接加载的浏览器代码和本地素材，版本 0.3.47。
- [`zotero-plugin/`](zotero-plugin)：当前 Zotero 插件源码，版本 0.5.15。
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
