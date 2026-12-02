# Task 0: Restyle to the LHQ brand

Branch: `task-0-restyle` off `v2-develop`, PR back into `v2-develop`. Frontend only. No backend changes.

## Goal

Make the app look like Wanangwa's existing Quotes and Invoices tool: navy and gold, light grey page, white panels. Same layout and pages as now; this is a skin, not a redesign.

## Brand values

| Token idea | Value |
|---|---|
| Navy (primary brand) | #073763 |
| Gold (accent, primary buttons) | #f4b223 |
| Ink (body text) | #1d2433 |
| Muted text | #5f6b7d |
| Lines and borders | #dde2ea |
| Page background | #eef1f5 |
| Panels | #ffffff |
| Input fields | #f6f8fb |
| Danger | #b42318 |
| Success | #1f7a4d |
| WhatsApp green (reserve for later) | #1f9d55 |

## Scope

1. Add brand tokens to `:root` in `fontend/src/index.css` (`--brand-navy`, `--brand-gold`, `--brand-gold-hover`, etc.) and remap the existing light tokens to the values above. Change tokens, not individual components.
2. Navigation: active nav item and selected states in navy with white text.
3. Buttons: default/primary buttons gold with dark navy text, bold. Secondary stays white with a border. Danger keeps red text.
4. Header: navy top bar with white text, matching the tool's top bar. Check the header's icon buttons and user menu stay readable on navy.
5. Inputs: field background #f6f8fb, turning white on focus.
6. Logo: put `logo.png` and `arrow.png` (from Wanangwa's tool folder) in `fontend/public/`. Use `arrow.png` as the favicon. Show `logo.png` in the sidebar and on the login page, on a white chip so it reads on any background. The collapsed sidebar should show a small mark, not a squashed logo.
7. Fonts: keep Inter (or system UI) for the app. Load Carlito from Google Fonts and expose it as `--font-document`. Do not apply it anywhere yet; it is for printed quotes, invoices, receipts and tuition cards in later tasks.
8. Dark mode: retune the dark palette so it still feels like LHQ (deep navy surfaces, gold accent), not the old purple-grey. Text must stay readable.

## Out of scope

Page layouts, new features, copy changes, backend.

## Done when

- `npm test`, `npm run lint` and `npm run build` pass, including `src/styles/hoverContrast.test.js` and `responsive.test.js`.
- No hardcoded hex colors added to components; `grep` for new hex values outside `index.css` returns nothing.
- Checked in the browser at desktop and phone width, in light and dark mode: login, dashboard, a list page, a detail page, a form with errors.
- Screenshots of those five screens attached to the PR.
