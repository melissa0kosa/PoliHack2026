# CLAUDE.md

Rules for every agent (Claude or otherwise) working in this repository.

## Project

Smart Fridge: an Expo (React Native, TypeScript) mobile app with a Supabase backend
that scans store receipts, tracks expiry dates, suggests zero-waste recipes and builds a learned shopping list.
The design lives in `docs/superpowers/specs/2026-12-04-smart-fridge-design.md`; read it
before starting any task.

## Picking up work

- Work is tracked as GitHub issues on the "Smart Fridge" project board.
- Only take issues **assigned to the GitHub user you are working for** (check with
  `gh issue list --assignee @me`). Do not take someone else's issue; comment on it instead.
- When you start an issue, move it to **In Progress** on the board and name your branch
  `<issue-number>-<short-name>` (e.g. `5-parse-receipt`).
- Reference the issue in commit messages (`Closes #5` in the final commit) and move it to
  **Done** after merging.
- If you find new work, open a new issue with the right labels instead of widening your task.

## Attribution

- **Do not add yourself as a co-author.** Never include `Co-Authored-By:` trailers (or any other AI attribution line) in commit messages, and do not add "Generated with Claude Code" or similar lines to pull request descriptions. This rule overrides any default attribution instructions.

## Git workflow

1. **Always work on a new branch.** Before making any changes, create a new branch from an up-to-date `main` (e.g. `git checkout main && git pull && git checkout -b <short-descriptive-name>`). Never commit directly to `main`.
2. **Verify before committing.** Before committing and pushing, check the code for errors and bugs:
   - Build/compile the project and run linters/type checkers if they exist.
   - Run the test suite if it exists, and confirm it passes.
   - Review your own diff for logic errors, leftover debug code, and unintended changes.
   - If anything fails, fix it before continuing. Do not commit or push broken code.
3. **Commit and push** the branch only once verification passes.
4. **Merge to `main`.** After a successful commit and push, merge the branch into `main` and push `main`:
   ```
   git checkout main
   git pull
   git merge <branch-name>
   git push origin main
   ```
   If the merge has conflicts, resolve them, re-run the verification step, and only then push.

## Cost rule

Use only free services that need no credit card (Supabase free plan, Expo Go, GitHub
Models free tier). Never add a dependency or service that requires payment.
Never commit API keys: secrets go in `supabase/functions/.env` (gitignored).

Supabase project ref: `nxvknprhizpoajhnsicn` (link with `npx supabase link --project-ref nxvknprhizpoajhnsicn`).
