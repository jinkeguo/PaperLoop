# 构建与测试 / Build and test

## 当前源码 / Current source

- `browser-extension/`: loadable browser extension 0.3.47.
- `zotero-plugin/`: Zotero plugin 0.5.15.
- Original `src/`, `lib/`, `paperloop-zotero-bridge/`, `build.sh` and `gulpfile.js` retain the historical 0.3.11 upstream build baseline. The current release packages the supplied runtime source directly; it does not recompile or replace the Translator engine.

## 打包 / Package

Use PowerShell 7.4 or later on Windows and Node.js 22 or later. The standalone CLI scripts also run in Windows PowerShell 5.1.

```powershell
node scripts/test-paperloop-release.cjs
./scripts/build-paperloop-release.ps1 -OutputDirectory paperloop-release/verified-0347-final
./scripts/audit-paperloop-release.ps1 -PackageDirectory paperloop-release/verified-0347-final
./scripts/build-paperloop-share.ps1 -PackageDirectory paperloop-release/verified-0347-final
```

Packages are created once, with fixed ZIP entry timestamps, at:

- `paperloop-release/verified-0347-final/PaperLoop-Browser-Extension-0.3.47.zip`
- `paperloop-release/verified-0347-final/PaperLoop-for-Zotero-0.5.15.xpi`
- `paperloop-release/verified-0347-final/PaperLoop-0.3.47-Share.zip`
- `paperloop-release/verified-0347-final/PaperLoop-0.3.47-Agent.zip`

The two extension packages exclude test files, generated browser metadata and local scripts. The share ZIP adds the Windows clients, the installable `paperloop-collect` skill and the Chinese guide. The smaller Agent ZIP includes the same collection client and skill for an existing installation. The audit compares every archive entry against its source. Existing output files are not overwritten; use another output subdirectory for a new build.

## 回归 / Regression checks

```powershell
node scripts/test-paperloop-release.cjs
node scripts/test-paperloop-browser.cjs
node scripts/test-paperloop-frame-routing.cjs
node scripts/test-workbench-inline-browser.cjs
node scripts/test-paperloop-agent-client.cjs
$pkg = 'paperloop-release/verified-0347-final/PaperLoop-for-Zotero-0.5.15.xpi'
./scripts/test-paperloop-native.ps1 -Package $pkg
./scripts/test-paperloop-native.ps1 -Package $pkg -AgentE2E
```

- The release runner runs browser and plugin test files plus launcher and report checks. The notebook and frame-routing suites start isolated Edge profiles.
- The inline UI and Agent integration suites require Playwright and Microsoft Edge. The integration suite also needs OpenSSL on PATH. It uses a temporary certificate for its local publisher fixtures. Place the audited browser ZIP next to the XPI.
- The native runner creates a disposable Zotero profile, data directory, HTTP port and temporary folder under `paperloop-release/`. Use `-ZoteroPath` for another installation and `-ReportTimeoutSeconds` to set the report timeout. The launcher checks the XPI hash and the test result. Run hosts sequentially.
- `-AgentReconnect` exercises a remembered connection across two starts. With `-AgentE2E`, `-CNKITranslatorDirectory browser-extension/paperloop-translators` also tests the supplied CNKI pair installed locally. The default controlled run uses the bundled fallback when the translators are missing.
- The separate `-AgentLive` option contacts public article pages in an isolated profile. It does not reuse institutional credentials. The default and `-AgentE2E` runs omit live publisher access.

See the [0.3.47 report](validation/v0.3.47.md) and [compatibility table](COMPATIBILITY.md). The supplied Translator engine and compiler remain unchanged. Keep temporary profiles, credentials and local run reports out of commits and release assets.

## Historical baseline

Upstream Zotero Connector commit: `48ad1fe09defb770f83a3268cf8ebe72ab9aba52`. Earlier 0.3.11 release verification included 131 Connector tests; this is historical evidence, not a claim that the old `npm test` suite was rerun for 0.3.35.
