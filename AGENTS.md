# Method Tutor Agent Guide

Method Tutor is a browser-based change-ringing method tutor. Keep guidance and code changes grounded in the existing project structure and behavior.

## Working Practices
- Before changing code, inspect the relevant source and nearby call sites or tests to identify the behavior's owner.
- Keep changes small and focused. Preserve existing naming, module boundaries, formatting, and unrelated user changes.
- Use vanilla JavaScript with ES modules in `src/js/**`. Avoid adding dependencies or frameworks for isolated changes.
- The source of truth is `src/**`; edit only source files unless explicitly asked otherwise. `web/**` is generated output and must not be hand-edited.
- Do not add or update project guidance for every code change. Follow the sync checklist below when the relevant comments, architecture, or build contracts change.

## Architecture
- `src/html/index.html` is the app entry page; `src/js/app.js` bootstraps the app.
- UI orchestration lives in `src/js/ui/**`.
- `src/js/lib/RingingPractice.js` owns the tutor runtime lifecycle, option normalisation, row progression, and hot-path canvas rendering/caching.
- `src/js/lib/PlaceNotation.js` is the source of truth for notation expansion, normalisation, and parsing into runtime permutations.
- `src/js/lib/Canvas.js` provides canvas scaling and pixel-ratio handling.
- `src/js/ui/Tutor.js` maps chooser inputs to a `RingingPractice` instance and computes line/highlight options for followed-bell feedback.

## Build and Validation
- Install dependencies with `npm install` when needed.
- Run `npm run build` after source changes; it generates distributable files under `web/`.
- Run `npm start` for a build, watch process, and local server at `http://localhost:8080` when browser behavior needs checking. `npm run watch` rebuilds without serving.
- There is no dedicated automated test script. Run any focused checks available for the changed behavior, then manually smoke-test relevant browser flows when runtime behavior changes.
- For documentation-only changes, review the diff and check references; a build is unnecessary.
- Builds modify generated files under `web/` and substitute `{{DATE}}` in the source HTML and service worker. Keep those placeholders intact in `src/html/index.html` and `src/js/service-worker.js`.

## Dependency Updates
- Check `npm outdated` for newer releases and `npm audit` for known vulnerabilities before updating.
- Use `npm update --save-dev` for updates within declared version ranges. Review major-version release notes and compatibility before changing ranges; check Node.js engine requirements and the CLI options used by scripts in `package.json`.
- After changing dependency ranges, run `npm install` to regenerate `package-lock.json`. Keep the lockfile in sync with `package.json`; do not edit the lockfile by hand.
- `npm audit fix` can apply available non-breaking fixes. Review the resulting dependency changes and rerun `npm audit`; do not use `--force` without explicitly reviewing breaking upgrades.
- Assume the user is happy to update to the latest LTS version of Node.js if required but not beyond.
- Update the README development instructions to align with selected dependency versions.
- Validate with `npm ls` and `npm run build`; there is no dedicated test script. Smoke-test the app if runtime behavior may be affected. Builds may rewrite generated `web/` files; do not hand-edit or include generated churn unless distribution output is intentionally part of the change.

## Code and Documentation Conventions
- Match the formatting of the file being edited; formatting is not fully standardized across the repository.
- Use JSDoc-style block comments in `src/js/**` for module purpose and non-trivial public helpers.
- In JavaScript, update nearby comments when behavior, assumptions, or control flow changes; use concise inline comments only for non-obvious logic.
- In `src/css/**`, retain short file-header or section-intent comments. In `src/html/index.html`, retain structural comments for JavaScript wiring points.
- Use domain terms consistently: stage, place notation, rows, hunt bells, lead, and plain course.

## Change Sync Checklist
1. Update or remove comments and documentation that no longer match runtime behavior.
2. When module responsibilities or cross-module contracts change, update the architecture guidance in this file.
3. Keep generated-output guidance accurate; document behavior in `src/**`, never by editing `web/**`.
4. If build or validation commands change, update this file and the relevant developer documentation.
