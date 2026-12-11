# Translation notes

Choose a language in the gear menu. The choice is stored in `js-temim:save:v1`, under
`preferences.language`, alongside the existing preferences. Without a saved choice, the game matches
the browser's preferred languages in order, accounting for Portuguese regions and Chinese scripts.
It falls back to English if none match.

| Code      | Language              |
| --------- | --------------------- |
| `en`      | English               |
| `es-ES`   | Spanish (Spain)       |
| `de`      | German                |
| `fr`      | French                |
| `pt-PT`   | Portuguese (Portugal) |
| `pt-BR`   | Portuguese (Brazil)   |
| `it`      | Italian               |
| `nl`      | Dutch                 |
| `ru`      | Russian               |
| `zh-Hans` | Simplified Chinese    |
| `zh-Hant` | Traditional Chinese   |
| `ja`      | Japanese              |

The translations are machine-assisted, with edits to interface wording and game terminology. All
catalogs include the interface, 160 puzzle titles/objectives and the help text.

To add a language, copy `en.json`, translate its string values and add its code/native name to
`LANGUAGES` in [localization.mjs](../localization.mjs). Missing strings fall back to English.
`language: 'auto'` in [configuration.mjs](../configuration.mjs) enables browser matching; a language
code can override the initial default, while an explicit saved choice still takes precedence.

- Keep object keys and numeric IDs unchanged. Puzzle IDs are the original level numbers.
- Keep the original game title in Latin-script languages. Non-Latin scripts may translate it.
- Preserve `{number}`, `{title}` and `{points}` in templates; their order may change.
- Use `\n` for line breaks. Preserve spaces around help fragments, which are split at the original
  formatting and link boundaries.
- Help text is grouped by topic ID, then paragraph and run numbers. Images, formatting and link
  targets come from the original help archive.
- Custom machine descriptions and saves are never translated or rewritten when changing language.

Logos, score artwork and text inside help images remain original raster graphics.

To verify the English catalog against the supplied original resources:

```sh
npm run extract:texts -- --check
```

`npm run extract:texts` regenerates and **overwrites `en.json`**. It does not modify other
languages.
