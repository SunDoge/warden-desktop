# Warden Desktop

Warden Desktop demonstrates a native Wabou password-vault client built with the
Bitwarden-compatible Rust SDK. It is an experimental independent client and is
not affiliated with or endorsed by Bitwarden Inc.

## Scope

- Email and master-password login for US, EU, and self-hosted servers.
- Two-step login with authenticator codes, email codes, and YubiKey OTP.
- Vault sync, search, folder management, item details, secure credential/card
  copying, and native authenticator-code generation.
- Open saved HTTP(S) websites in the system browser and update favorites
  without loading editing secrets into QuickJS.
- Create, edit, and move personal login, secure-note, and card items to trash.
- Configurable local password generation through the pinned Rust SDK.
- Explicit lock, native idle lock, and conditional clipboard clearing with
  persisted, configurable timeouts.
- No tray, autofill, attachments, organizations UI, biometric unlock,
  Duo, or WebAuthn yet.

The SDK dependencies are pinned to commit
`fbd21679c1c3690cba424ad3dbb0ba662eb9863e`; an upstream `main` update cannot
silently change this build.

## Security boundary

The master password is owned by the native `secure-input` widget in zeroizing
Rust memory. It never becomes a DOM value, a QuickJS string, a command argument,
or an environment variable. Authentication, synchronization, decryption, and
clipboard access all happen in Rust. Decrypted fields used by the item editor
cross the native bridge and live in QuickJS memory while unlocked. Ordinary
browse-detail responses redact passwords, TOTP seeds, card security codes, and
all but the last four card-number digits. Full editing fields are loaded only
after an explicit Edit action; passwords outside edit mode are copied by item
ID through the native bridge. Authenticator seeds remain in Rust during normal
browsing; only the current generated code and its expiry cross into QuickJS for
display.

DevTools are disabled because UI snapshots could otherwise contain decrypted
item names and usernames. Clipboard clearing is conditional: after the selected
timeout the app clears only the value it wrote, so it does not erase a newer
clipboard entry. Auto-lock and clipboard policies are validated in Rust and
persisted in the versioned redb preferences store.

This still is not production-hardened. In particular, decrypted titles and
vault fields live in the QuickJS heap while unlocked, memory locking is not
implemented, and the upstream Password Manager Rust
SDK describes itself as internal and unstable.

## License

The Bitwarden SDK revision used here offers GPL-3.0 or the Bitwarden SDK
License for its default sources. This project selects the GPL-3.0 option and
declares `GPL-3.0-only`; distribution must comply with the SDK and all other
dependency licenses. A commercial Bitwarden SDK agreement is a separate
option.

## Run and verify

For source development, clone Wabou beside this repository:

```text
projects/
├── wabou/
└── warden-desktop/
```

Rust path dependencies and Bun workspaces intentionally resolve through
`../wabou`, so Warden tracks local Wabou API changes without publishing either
project. These dependencies will move to pinned prereleases once the public
API settles.

Use a disposable test vault without two-step login:

```sh
mise exec -- bun install
mise exec -- bun run build
mise exec -- bun run test
cargo test --all-targets
mise exec -- bun run wabou -- run
```

Do not use a real vault to evaluate this prototype.

### Keyboard workflow

- `Primary+F` or `Primary+K` focuses vault search.
- `ArrowUp` and `ArrowDown` move through filtered items while search is focused;
  `Escape` clears the query.
- `Primary+N` opens a new item and `Primary+R` synchronizes the vault.
- `Primary+S` saves the item editor and `Escape` closes it.

`Primary` maps to Command on macOS and Control on Windows and Linux.

To exercise the native service against a disposable Vaultwarden account, put
its credentials in a JSON file containing `email`, `password`, and `server_url`,
then run:

```sh
cargo run --bin warden-live-crud -- /tmp/warden-test.json
```

The verifier creates, reads, updates, and moves one login, secure note, and card
to trash. It also creates, renames, and deletes a folder around a disposable
item, verifies password-generation policy, and cleans up the fixtures it
creates.

### Test the unlocked UI without credentials

The explicit Vite `ui-test` mode renders the same `VaultScreen` with
deterministic fake items. Normal `dev`, `run`, and packaged builds always use
the real login entry; the fixture is selected only for development and
headless rendering.

```sh
WABOU_CAPTURE_MODE=ui-test \
  ../wabou/.agents/skills/wabou-debug/scripts/capture-png.sh \
  . /tmp/warden-vault.png 1100 720

# Select the first item and capture its detail view.
WABOU_CAPTURE_MODE=ui-test \
  ../wabou/.agents/skills/wabou-debug/scripts/capture-png.sh \
  . /tmp/warden-details.png 1100 720 250 215

# Capture the deterministic login fixture (window id 5).
WABOU_CAPTURE_MODE=ui-test WABOU_CAPTURE_WINDOW_ID=5 \
  ../wabou/.agents/skills/wabou-debug/scripts/capture-png.sh \
  . /tmp/warden-login.png 900 680
```
