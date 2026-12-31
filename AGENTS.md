# Method Tutor Agent Guide

Method Tutor is a browser-based change-ringing tutor built with vanilla JavaScript and ES modules.

## Working Practices
- Read relevant source and call sites before editing. Keep changes focused and preserve unrelated user changes.
- Edit `src/**`, not generated `web/**`. Avoid new dependencies or frameworks for isolated changes.
- Match existing naming and formatting. Use JSDoc for modules and non-trivial public helpers; comment only non-obvious logic.
- Keep related documentation accurate, but update only the relevant existing text. README changes are appropriate when new or changed functionality makes its instructions or user-facing information inaccurate; keep those edits concise and do not add paragraphs describing implementation details or the change itself. Update this guide only when its contracts or conventions change.
- Add tests only for meaningful behavior introduced or fixed by the change. Prefer a small number of focused cases in existing test files; do not add tests that merely restate implementation details, check constants or trivial accessors, or expand coverage without a clear need.

## Architecture
- Entry and bootstrap: `src/html/index.html` and `src/js/app.js`.
- UI: `src/js/ui/**`; `ChooseOptions.js` owns the bell grid and indicators, and `Tutor.js` launches practice.
- Runtime and rendering: `src/js/lib/RingingPractice.js`; canvas scaling: `src/js/lib/Canvas.js`.
- Place notation and bell symbols: `src/js/lib/PlaceNotation.js`.
- Call validation: `src/js/lib/Calls.js`; structured editor and atomic method updates: `src/js/ui/Calls.js`. Apply search/hash metadata together so stage changes cannot clear newly supplied calls.
- Touch generation: `src/js/lib/Touch.js`.

## Build and Validation
- Install dependencies with `npm install` when needed; run `npm run build` after source changes.
- `npm start` builds, watches, and serves at `http://localhost:8080`; `npm run watch` rebuilds without serving.
- There is no test script. Use focused checks and browser smoke tests; documentation-only edits need only a diff/reference review.
- The dev container runs its system Chromium without the Chromium sandbox for local browser checks. Tools bypassing `/usr/bin/chromium` must pass `--no-sandbox` themselves; do not reintroduce sandbox or host namespace requirements. Avoid untrusted websites.
- Preserve `{{DATE}}` in `src/html/index.html` and `src/js/service-worker.js`. Builds generate `web/**` and copy `src/img/LICENSE` to `web/LICENSE`.

## Dependency Updates
- Check `npm outdated` and `npm audit`; use `npm update --save-dev` within existing ranges.
- Review major upgrades, Node.js requirements, and build-tool compatibility. Stay at or below the latest Node.js LTS.
- Regenerate the lockfile with `npm install`, never by hand. Review `npm audit fix` changes and rerun `npm audit`; do not use `--force` without reviewing breaking upgrades.
- Update README development instructions only if the dependency change affects setup or usage, keeping edits limited to the relevant instructions. Then run `npm ls` and `npm run build`. Do not include generated churn unless requested.

## Visual and Design Guidance
- Use Fluent-inspired spacing, system typography, restrained corners, and thin borders; keep shadows subtle.
- Reuse colour tokens: `#002856` light-theme accent, neutral greys, and accessible dark-theme variants. Preserve ringing line and error colours.
- Keep buttons and headings uppercase; option labels and explanations remain sentence case.
- Use local Material Symbols, preserving brand icons and accessible names. Keep the icon list and Apache license in `src/img/LICENSE`.
- Align headings and controls using `--chooser-width` (340px maximum). Bell cells stay centred, at least 40px wide and 44px high; wrap stages 3-16 into balanced rows instead of widening or clipping.
- Avoid doubled borders, misplaced dividers, and clipped rounded corners.
- Radio selections use bold text, white/black selected surfaces in light/dark mode, and a sliding indicator below the selected cell. Keep the selected surface on hover.
- Other Options aligns with headings when closed and animates 12px inward when opened. Hover underlines the title only. The open block has no shadow: accent border in light mode, matching radio-group border in dark mode.
- Make labels clickable across the full row. Preserve native controls, keyboard focus, inset select chevrons, and subtle hover feedback on active practice icons.
- Initial indicators and hash restoration are instant; later changes can animate between rows and columns. Respect reduced motion and forced colours.
- Maintain contrast of at least 4.5:1 for normal text and 3:1 for essential control boundaries/indicators; never rely on colour alone.
- Check fresh built assets in both themes, narrow/short and desktop viewports, keyboard mode, forced colours, and reduced motion. For selector changes, check stages 3-16, resizing, stage reduction, and initial loading.
