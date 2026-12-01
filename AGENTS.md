# Repository instructions

## Branch confirmation

- Before editing files for a new task, check the current Git branch. Tell the user which branch is checked out and propose a fresh, task-specific branch based on `origin/main`.
- When an interactive question tool is available, ask for branch confirmation in a selection view. Offer creating the proposed branch as the recommended option and pausing as the other option. Use a plain-text question if the tool is unavailable.
- Wait for explicit confirmation before creating the branch or editing files. A request to implement, commit, push, or merge does not by itself confirm the branch choice.
- After checking out the confirmed new branch, run `git pull --ff-only origin main` on that branch before editing files. The local `origin/main` reference can be stale, so creating the branch from it is not enough. If the pull fails, stop and resolve the blocker before starting work.
- Reuse the current branch only for follow-ups to the same task while its pull request is unmerged (or has not been opened), or when the user explicitly authorizes using that branch for the task. Once its pull request has merged, ask again before starting any further edits.

## Desktop and mobile support

- Treat desktop and mobile as required for every user-facing change, even if the request mentions only one. Omit a layout only if the user explicitly approves that exception for the change; record its scope in the spec or acceptance notes.
- Keep both layouts on the same page, sharing search, state, and behavior. Adapt the controls and presentation to each screen size so the same tasks remain usable.
- Plan and verify the affected flow at a phone width (around 390 CSS pixels; also check 320 for layout changes) and a wide desktop width. Use real iPhone Safari for changes to touch, text entry, calling, or file handling when available. Report missing checks rather than assuming coverage. See the [responsive acceptance checks](docs/test-plan.md#desktop-and-mobile-acceptance).

## Push and merge

- When the user asks to push and merge, push the task branch, open or reuse its pull request, and enable squash auto-merge so GitHub handles the required checks and merges when ready.
- Do not poll or watch for PR status or checks. Report the PR link and whether auto-merge was enabled. If GitHub cannot enable auto-merge, leave the PR open and report the blocker.
