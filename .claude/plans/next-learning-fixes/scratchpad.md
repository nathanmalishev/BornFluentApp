# Scratchpad — next learning feature review fixes

## Source

- Review findings from `/skill:phx-review` on uncommitted changes for `.claude/plans/next-learning-features/plan.md`.
- Planning from review: findings are research; no additional discovery agents needed.

## Decisions

- Backup replace must reconcile sync tombstones for removed categories/listening misses and persist local suppression for word/story progress because the sync API has no delete endpoint for those records.
- Settings resync should be an effect keyed on store `settings` changes with a guard for invalid local numeric edits.
- Cloze activity recording moves to the answer action, not a mount/effect trigger, so reloading answered URLs is idempotent.
- Preload cancellation must be enforced inside `clipPlayer` because cleanup can run after `resolveMedia` has started.

## Dead ends / constraints

- Android APK verification remains blocked in the current environment (no Java runtime/Android SDK); fix plan includes it as an explicit final verification item to run elsewhere.
- Avoid new server endpoints per original plan constraints.
