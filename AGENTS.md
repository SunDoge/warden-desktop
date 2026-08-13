# Warden Desktop agent guidance

Warden Desktop is developed beside `../wabou` and intentionally consumes its
current Rust crates and JavaScript packages through relative paths.

For rendering, layout, clipping, resize, hit-testing, platform, or performance
bugs, read and follow `../wabou/.agents/skills/wabou-debug/SKILL.md`. Validate
the failing layer and restart the native process after Rust changes.

Never use a real password vault for automated or exploratory tests. Keep master
passwords and decrypted secrets out of QuickJS, logs, fixtures, snapshots,
command arguments, and environment variables.
