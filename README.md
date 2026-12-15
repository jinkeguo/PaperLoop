[English](README.md) | [简体中文](README.zh-CN.md)

# PaperLoop

Take notes and save papers and figures to Zotero as you read. You can also give a local agent article links to collect papers and download full text into the collections you choose.

## What's new

Browser extension **0.3.47** · Zotero plugin **0.5.15**

Give your AI agent a paper link. PaperLoop reads the citation in your browser and saves the available PDF to your chosen Zotero collection. Open the Agent menu to see which papers have a local PDF.

Connect once in Zotero and choose whether to remember the browser. Toggle collections individually and switch between English and Chinese in either menu.

[Release notes](docs/releases/v0.3.47.md) · [Agent quick start](docs/INSTALLATION.md#collect-with-a-local-agent) · [Agent workflow](cli/paperloop-collect/SKILL.md) · [Agent ZIP](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.47/PaperLoop-0.3.47-Agent.zip)

## Download and install

1. Download the [complete share package with Agent scripts](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.47/PaperLoop-0.3.47-Share.zip), or get the [browser extension 0.3.47](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.47/PaperLoop-Browser-Extension-0.3.47.zip) and [Zotero plugin 0.5.15](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.47/PaperLoop-for-Zotero-0.5.15.xpi) separately.
2. Install the XPI through Zotero's Plugins manager and restart Zotero.
3. Use `browser-extension` in the extracted share package or unzip the standalone browser ZIP. Open Edge/Chrome's extensions page, enable developer mode, and load the folder containing `manifest.json`.

Already using PaperLoop? Keep the existing browser extension directory, replace its files, reload the extension, and refresh open webpages. Install Zotero plugin 0.5.15 if needed.

[Installation and upgrade guide](docs/INSTALLATION.md) · [Latest release](https://github.com/jinkeguo/PaperLoop/releases/latest)

### Collect your first paper

1. Open the browser you use for institutional access. In Zotero’s **Agent menu**, choose a collection and click **Connect Edge** or **Connect Chrome**. Select **Remember** to reconnect when Zotero reopens.
2. Give a local agent that can run PowerShell the article link and the [command examples](docs/INSTALLATION.md#collect-with-a-local-agent). Try this request

   > Save this paper to my “Review” collection. Download the PDF if available and confirm that both the citation and the file reached Zotero.

3. Check **Agent menu** in Zotero or the browser sidebar. If the site requests sign-in or verification, finish in the browser and ask your agent to resume the same job.

## Interface preview

These screenshots follow a local agent collecting two papers from arXiv. Expand the Zotero items to see the downloaded PDFs and snapshots.

<img src="docs/assets/agent-0347-article.png" width="810" alt="Article and PaperLoop sidebar in Edge">

<p>
  <img src="docs/assets/agent-0347-browser.png" width="240" alt="Two papers with local PDFs in the browser menu">
  <img src="docs/assets/agent-0347-zotero-en.png" width="550" alt="Zotero Agent menu showing both saved papers">
</p>

<img src="docs/assets/agent-0347-library.png" width="810" alt="PDF and snapshot attachments in Zotero">

[Test report](docs/validation/v0.3.47.md) · [Screenshot sources](docs/assets/SCREENSHOTS.md)

### Cow Cat theme

| Light theme | Dark theme | Image collection |
| --- | --- | --- |
| ![PaperLoop reading notes in the light theme](docs/assets/paperloop-0.3.35-cowcat-light.png) | ![PaperLoop reading notes in the dark theme](docs/assets/paperloop-0.3.35-cowcat-dark.png) | ![PaperLoop multi-image collection](docs/assets/paperloop-0.3.35-cowcat-gallery.png) |

## Source and development

- [`cli/`](cli) contains the local Agent and citation-ordering commands.
- [`browser-extension/`](browser-extension): current loadable browser code and local assets, version 0.3.47.
- [`zotero-plugin/`](zotero-plugin): current Zotero plugin source, version 0.5.15.
- [Build and test](docs/BUILD_AND_TEST.md): packaging and regression checks for this release.
- The original `src/`, `lib/`, `paperloop-zotero-bridge/` and upstream build scripts are retained as the historical 0.3.11 development baseline; they are not the current release entry point.

## Documentation

- [Changelog](CHANGELOG.md)
- [Credits](docs/CREDITS.md)
- [Privacy](docs/PRIVACY.md)
- [Architecture baseline](docs/ARCHITECTURE.md)
- [Contributing](CONTRIBUTING.md)
- [Earlier 0.3.11 workflow demo](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.11/PaperLoop-0.3.11-demo.mp4)

## About

PaperLoop is an independent modified distribution of [Zotero Connector](https://github.com/zotero/zotero-connectors), not an official Zotero product. It retains the supplied translator and extraction pipeline. Website capture and full-text access depend on the site's translator and your access permissions.

See [build and test](docs/BUILD_AND_TEST.md) for the Edge regression suite and [compatibility coverage](docs/COMPATIBILITY.md) for Zotero 7–10 runtime checks.

Code is distributed under AGPLv3; see [COPYING](COPYING) and [NOTICE.md](NOTICE.md). Theme image sources and their separate licenses are recorded in [SOURCES.md](browser-extension/images/paperloop-themes/SOURCES.md).
