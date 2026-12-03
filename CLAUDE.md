# CLAUDE.md

Rules for every agent (Claude or otherwise) working in this repository.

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
