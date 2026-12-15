# 致谢 / Credits

感谢以下项目的维护者与贡献者。 / Thanks to the maintainers and contributors of:

- [Zotero Note Editor](https://github.com/zotero/note-editor)：Zotero 原生笔记编辑器，PaperLoop 的原生图文笔记与之兼容。 / The native editor used by Zotero for PaperLoop notes.
- [ProseMirror](https://github.com/ProseMirror/prosemirror)：Zotero 笔记编辑器的基础。 / The editing framework underlying Zotero's note editor.
- [DOMPurify — Cure53 and contributors](https://github.com/cure53/DOMPurify)：浏览器端笔记 HTML 清理。 / Sanitizes note HTML in the browser.
- [Zotero Connector](https://github.com/zotero/zotero-connectors) 和 [Zotero Translators](https://github.com/zotero/translators)：网页识别、题录与附件提取。 / Page detection, metadata and attachment capture.

浏览器端编辑区使用原生 contenteditable；没有把 ProseMirror 作为浏览器端编辑器打包。 / The browser editing area uses native contenteditable; ProseMirror is not bundled as its browser editor.

摄影主题署名与许可 / Theme photo credits and licenses: [SOURCES.md](../browser-extension/images/paperloop-themes/SOURCES.md).

浏览器宠物交互参考 / Browser companion interaction references: [VS Code Pets](https://github.com/tonybaloney/vscode-pets), Tony Baloney and contributors; [oneko.js](https://github.com/adryd325/oneko.js), adryd325 and contributors. 宠物插画为 PaperLoop 新绘制，未打包这些项目的代码或素材。 / Pet artwork is newly drawn for PaperLoop; no code or artwork from these reference projects is bundled.

## 题录提取与字体 / Translators and typefaces

[CNKI and CNKI Refer](https://github.com/l0o0/translators_CN) are included unchanged under AGPL-3.0-or-later. CNKI credits Aurimas Vinckevicius, Xingzhong Lin and jiaojiaodubai. CNKI Refer credits jiaojiaodubai. The sources and license headers are in `browser-extension/paperloop-translators/`.

The Zotero interface uses [Caveat](https://github.com/googlefonts/caveat), [Inter](https://github.com/rsms/inter) and [Newsreader](https://github.com/productiontype/Newsreader). Each font is distributed with its SIL Open Font License 1.1 in `zotero-plugin/fonts/` inside the XPI.
