# Orbit interface languages

Orbit follows the browser or web view’s language unless you choose a language during setup or in **Settings → General → Language**. The choices are English, 한국어, 日本語, 简体中文 and 繁體中文. Traditional Chinese is selected for `Hant`, including the usual defaults in Taiwan, Hong Kong and Macao. Unsupported locales use English.

The choice is stored per browser profile and origin, not in the workspace database. Selecting the system default removes the override. Changing languages reloads the current window: save unsent text and finish terminal work first. Reload other open tabs to pick up the change. The desktop bridge passes the resolved language to the Mac menus or Windows tray.

Only interface labels change. Conversation text, agent output, user-defined names and paths stay as written. Host diagnostics, external tools and historical records can still appear in their original language.

## Editing translations

1. Korean UI literals are the source labels. `scripts/ui-copy.mjs` reads client code, and the Vite plugin wraps static labels at build time. Native shells mark strings with `orbitText(...)`. Use stable IDs for protocol values, comparisons and storage, and translate only their displayed labels. Never pass a user message to `text()`.
2. Add the corresponding keys in `web/locales/{en,ja,zh-CN,zh-TW}.json`. Preserve named placeholders such as `{name}` and `{port}`. For reordered sentences use a complete phrase with `interpolate`, not concatenated fragments. Avoid translating shortcuts, flags or executable names.
3. Run `npm run check:locales` for missing, empty, obsolete and placeholder-mismatched entries, then `npm run check`, `npm test` and `npm run build`. Check the actual screen with `npm run preview -- --port 47822`. Review long labels and confirm that changing the language does not change the underlying action.

The initial translations use machine-assisted drafts with manual edits. Corrections are welcome: include the screen, language, current text and suggested replacement. Do not include chat logs, real workspace names or credentials.
