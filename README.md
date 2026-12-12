[English](README.md) | [简体中文](README.zh-CN.md)

# PaperLoop

Take notes and save papers and figures to Zotero as you read. You can also give a local agent article links to collect papers and download full text into the collections you choose.

## What's new

Browser extension **0.3.46** · Zotero plugin **0.5.14**

- Pair your usual browser and give a local agent a CNKI or ScienceDirect article link. It will extract the citation and save it to the Zotero collection you choose.
- The agent downloads available PDFs and adds missing full text to existing items.
- If the site asks you to sign in or complete a verification step, the task pauses. Finish in your browser, then ask the agent to resume.

[Release notes](docs/releases/v0.3.46.md) · [Agent quick start](docs/INSTALLATION.md#collect-with-a-local-agent) · [PowerShell client](cli/paperloop-agent.ps1)

## Download and install

1. Download the [complete share package with Agent scripts](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.46/PaperLoop-0.3.46-Share.zip), or get the [browser extension 0.3.46](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.46/PaperLoop-Browser-Extension-0.3.46.zip) and [Zotero plugin 0.5.14](https://github.com/jinkeguo/PaperLoop/releases/download/v0.3.46/PaperLoop-for-Zotero-0.5.14.xpi) separately.
2. Install the XPI through Zotero's Plugins manager and restart Zotero.
3. Use `browser-extension` in the extracted share package or unzip the standalone browser ZIP. Open Edge/Chrome's extensions page, enable developer mode, and load the folder containing `manifest.json`.

Already using PaperLoop? Keep the existing browser extension directory, replace its files, reload the extension, and refresh open webpages. Install Zotero plugin 0.5.14 if needed.

[Installation and upgrade guide](docs/INSTALLATION.md) · [Latest release](https://github.com/jinkeguo/PaperLoop/releases/latest)

### Collect your first paper

Select a collection in Zotero and click **Agent → 开始配对**. On an ordinary webpage, open the PaperLoop sidebar, click **Agent · 未开启**, paste the code and confirm pairing. Use the complete package for the Windows PowerShell scripts. Give your local agent the article link and the [command examples](docs/INSTALLATION.md#collect-with-a-local-agent).

> Save this article to my “Review” collection, download the PDF if available and confirm whether it reached Zotero.

## Interface preview

Check Agent progress, filter Word citations and drag papers into order in the Zotero list. This preview uses sample records.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/paperloop-0.5.14-workbench-dark.png">
  <img src="docs/assets/paperloop-0.5.14-workbench-light.png" width="790" alt="PaperLoop Agent task overview and citation order">
</picture>

Cow Cat theme screenshots of the actual browser interface with isolated demo content.

| Light theme | Dark theme | Image collection |
| --- | --- | --- |
| ![PaperLoop reading notes in the light theme](docs/assets/paperloop-0.3.35-cowcat-light.png) | ![PaperLoop reading notes in the dark theme](docs/assets/paperloop-0.3.35-cowcat-dark.png) | ![PaperLoop multi-image collection](docs/assets/paperloop-0.3.35-cowcat-gallery.png) |

## Source and development

- [`cli/`](cli) contains the local Agent and citation-ordering commands.
- [`browser-extension/`](browser-extension): current loadable browser code and local assets, version 0.3.46.
- [`zotero-plugin/`](zotero-plugin): current Zotero plugin source, version 0.5.14.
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
