# PaperLoop interface previews

The 0.5.14 light and dark previews use the shipped workbench and Agent status components rendered in isolated Edge. The library, article names and task results are sample data. The dark preview shows a paused verification request.

Set `PAPERLOOP_PREVIEW_DIR` to an existing directory and run `node scripts/test-workbench-inline-browser.cjs` to reproduce the views. The browser notebook previews use the Cow Cat theme from 0.3.35.

## PaperLoop 0.3.27 screenshots

- `paperloop-0.3.27-light.png`: light-theme notebook.
- `paperloop-0.3.27-dark.png`: dark-theme notebook.
- `paperloop-0.3.27-gallery.png`: multi-image gallery.

Captured from the actual 0.3.27 browser UI code running in Microsoft Edge during the isolated notebook regression suite. The surrounding page, notes, collection labels and example figures are test fixtures, not a user's library. These are UI screenshots, not design mockups or live publisher-extraction evidence.

The photographic theme uses the same bundled image and attribution as the extension; see [theme sources](../../browser-extension/images/paperloop-themes/SOURCES.md).
