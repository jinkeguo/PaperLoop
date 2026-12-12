# 安装与更新 / Installation and upgrade

## 中文

本版包含浏览器扩展 **0.3.46** 和 Zotero 插件 **0.5.14**。浏览器使用 Microsoft Edge 验证。Zotero 7–10 的实测版本见 [兼容性记录](COMPATIBILITY.md)。

主题与宠物：点击顶部主题名切换配色。在设置里选择“缩小后 → 浏览器宠物”，再点击标题栏的“−”，即可变成奶牛猫或柴犬。拖动宠物改变位置，单击或按 Enter 恢复笔记。可单独指定宠物，或改回“简洁书签”。系统启用“减少动态效果”时，宠物保持静止。宠物只在网页内显示，不会出现在 Windows 桌面或浏览器设置页。

从上一正式版更新时，请同时更新浏览器扩展和 Zotero 插件。使用 Agent 请下载完整分享包，里面有 Windows PowerShell 脚本和两份操作说明。

### 首次安装

1. 从 [Release](https://github.com/jinkeguo/PaperLoop/releases/latest) 下载完整分享包，或使用本包中的浏览器扩展和 Zotero XPI。
2. 打开 Zotero 的插件管理器，点击齿轮，选择“从文件安装插件”，安装 `PaperLoop-for-Zotero-0.5.14.xpi`，然后重启。
3. 解压 `PaperLoop-Browser-Extension-0.3.46.zip`。如使用完整分享包，选择其中已解压的 `browser-extension` 文件夹。
4. 在 Edge 的 `edge://extensions` 或 Chrome 的 `chrome://extensions` 开启开发者模式，选择“加载解压缩的扩展”，打开直接包含 `manifest.json` 的文件夹。
5. 允许 PaperLoop 访问待用网页。若同时安装了官方 Zotero Connector，先停用其中一个，避免重复注入。

### 已有用户更新

1. 保存当前编辑内容。
2. 备份原浏览器扩展目录，再将新版文件覆盖到该目录，保留原扩展身份。
3. 在扩展管理页重新加载 PaperLoop，刷新已打开的网页。
4. 在 Zotero 中从文件安装新版 XPI，并重启 Zotero。

### 用本机 Agent 收藏文献

1. 在 Zotero 左侧选择可写分类。点击 PaperLoop 栏的 **Agent → 开始配对**，复制八位配对码并确认。也可从“工具 → PaperLoop · Agent 收藏授权”进入。
2. 在已登录学校账号的浏览器打开普通网页。在 PaperLoop 侧栏点击 **Agent · 未开启**，五分钟内粘贴配对码并点 **配对并开启**。看到“已开启 · 等待任务”后，保持两端运行。
3. 把包里的 `给Agent的操作说明.txt` 和知网或 ScienceDirect 论文详情链接交给能在这台电脑上运行 PowerShell 的 Agent。可以说“请将这篇论文收藏到综述选材，下载可用的 PDF，告诉我题录和全文各自是否保存成功。”
4. 点 **任务概览** 查看本次授权的任务统计。遇到登录或验证，在浏览器中完成后让 Agent 继续原任务。“仅题录”表示条目已保存，尚未确认 PDF。网站的全文访问权限仍然适用。
5. 选中同一文库的其他分类，点击状态栏的 **管理授权** 可以添加分类或设置默认分类。用完选择 **关闭授权**。授权最长四小时，重启 Zotero 后需要重新配对。

常规笔记无需配对。请把账号、密码、Cookie 和配对码留在本机，勿将它们发给 Agent。使用说明见完整包中的 `Agent-使用说明.txt`。

### 在 Zotero 编排文献

选中一个分类，点击 **开启编排**。拖动文献整行或按 Alt + ↑ / ↓ 调整顺序。灰置后文献暂停编号，仍留在原分类。通过 **已灰置** 筛选，选中文献后点击 **恢复** 即可重新编号。**结束编排** 返回 Zotero 原生列表。

点击 **关联 Word**，选择保留 Zotero 引文字段的已保存 `.docx`。按正文首次引用顺序排列后，可单独查看未引用文献。修改论文后先保存，再点 **按 Word 更新**。编排保存在本机，Word 文件内容保持原样。列表编号与期刊引文格式可能不同。

### 开始使用

打开文献页，写下笔记，右键收藏所需图片，选择 Zotero 文库与分类，然后点击保存。与段落关联的图片会出现在 Zotero 笔记右栏，未关联图片放在下方。同一张图可关联多个段落，仍复用同一个图片附件。

旧笔记在你再次保存时转换为两栏，不会批量改动。请保留布局表头“PaperLoop · 笔记”和“关联图片”，以便浏览器恢复段落与图片关系；正文、段落标题与图名可以编辑。其他设备没有 PaperLoop 插件时仍可阅读表格，显示比例可能不同。

不同段落的修改会自动合并；同一处被两端同时修改时，会保留备份，再由你选择保留哪一版。缺少 PDF 时，检查网站登录和全文权限。遇到问题可在 [Issues](https://github.com/jinkeguo/PaperLoop/issues) 提交网页链接、版本和提示文字。

## English

Current versions: browser extension **0.3.46**, Zotero plugin **0.5.14**. Browser checks use Microsoft Edge; see [compatibility coverage](COMPATIBILITY.md) for tested Zotero 7–10 versions.

Themes and pets: click the theme name to change colors. In settings, select “When minimized → Browser pet”, then click the header's “−”. Drag the cat or Shiba to move it; click or press Enter to reopen your notes. Choose a pet independently or switch back to the bookmark ribbon. Pets stay still when the system requests reduced motion. They appear inside webpages, not on the Windows desktop or browser settings pages.

Update both components when upgrading from the previous public release. Download the complete share package for the local Agent scripts on Windows.

### First installation

1. Download the complete share package from the [latest release](https://github.com/jinkeguo/PaperLoop/releases/latest), or use the browser extension and Zotero XPI included in this package.
2. Open Zotero's Plugins manager, select “Install Plugin From File” from the gear menu, choose `PaperLoop-for-Zotero-0.5.14.xpi`, and restart Zotero.
3. Extract `PaperLoop-Browser-Extension-0.3.46.zip`. If using the complete share package, select its already extracted `browser-extension` folder.
4. Enable developer mode at `edge://extensions` or `chrome://extensions`, select “Load unpacked,” and choose the folder containing `manifest.json`.
5. Allow site access. If the official Zotero Connector is also installed, disable one of the two extensions to avoid duplicate injection.

### Upgrade

Save current edits, back up the existing browser extension directory, and replace its files with the new version. Keep the same directory, reload the extension, and refresh open webpages. Install the new XPI through Zotero's Plugins manager and restart Zotero.

### Collect with a local agent

1. Select a writable collection in Zotero. Choose **Agent → 开始配对** in the PaperLoop bar, copy the eight-character code and confirm. The Tools menu also offers **PaperLoop · Agent 收藏授权**.
2. Open an ordinary page in the browser you use for institutional access. In the PaperLoop sidebar click **Agent · 未开启**, paste the code within five minutes and click **配对并开启**. Keep both apps running.
3. Give your local agent the article link and access to the extracted scripts. Use a CNKI article at `kns.cnki.net` or `kns8.cnki.net`, or a ScienceDirect article with a PII. Search results and standalone DOI or PDF links are unsupported.
4. Select **任务概览** to check the current session. Finish sign-in or verification in the paired browser and ask the agent to resume the same job. Only a `saved` result with `hasPDF: true` confirms full text. A `metadata_only` result means the citation was saved.
5. To add a collection in the same library, select it in Zotero and click **管理授权**. Use **关闭授权** to disconnect. Pairing lasts up to four hours and ends when Zotero restarts.

Run the following commands separately in Windows PowerShell from the extracted folder. First check that `enabled`, `paired` and `connected` are true. Replace the URL and collection key with your own. Omit `-CollectionKey` to use the default. Query an existing job by its returned ID. Use `resume` only after resolving a pause.

```powershell
.\paperloop-agent.ps1 status
.\paperloop-agent.ps1 collect -Url 'https://www.sciencedirect.com/science/article/pii/S0957417424010339' -CollectionKey ABCD1234 -WaitSeconds 90
.\paperloop-agent.ps1 job -JobID 'REPLACE_WITH_JOB_ID'
.\paperloop-agent.ps1 resume -JobID 'REPLACE_WITH_JOB_ID' -WaitSeconds 90
```

Pairing is optional for manual note-taking. Keep sign-in credentials, cookies, pairing codes and local connection files private.

### Arrange references in Zotero

Choose a collection and click **开启编排**. Drag rows or press Alt + ↑ / ↓ to reorder. Use **灰置** to leave a paper out of the numbering and **恢复** to bring it back. **结束编排** restores the native list.

Choose **关联 Word** to read a saved `.docx` with Zotero fields. Sort by the first citation in the main text and filter uncited papers. After editing, save your document and click **按 Word 更新**. The order is local. PaperLoop leaves the Word file unchanged.

### Use

Open a paper, write notes, collect images with a right-click, choose a Zotero library and collection, then save. Associated images appear beside their text in Zotero; unassociated images appear below. Reusing an image in several paragraphs does not duplicate the attachment file.

Existing notes switch to two columns when explicitly saved again, not in bulk. Keep the “PaperLoop · 笔记” and “关联图片” table headings so the browser can restore associations. Body text, paragraph titles, and image names remain editable. Devices without the plugin can still read the table, though column proportions may differ.

Edits to different paragraphs merge automatically. If both sides change the same content, both versions are backed up before you choose which to keep. Missing PDFs may require website login or full-text access. Report issues with the webpage URL, versions, and error message in [Issues](https://github.com/jinkeguo/PaperLoop/issues).
