# FLOAT Repository Integration

**Status:** Draft integration branch; not merged to `main`.
**Integration branch:** `integration/float-mainline-20261218`
**Main first parent:** `e738495e7462756b0020bee0a0c231b12f8ca1b5`
**Release-candidate second parent:** `6c8b838ed08bf86846189fce65264a90e5ed9d76`

## Tree reconciliation

The published branches had unrelated histories. The release-candidate implementation is the active product baseline. Obsolete main-only React/server TypeScript files are not copied into the active tree because they target old store, provider and workspace contracts and failed typecheck when combined with the newer source. Their complete history remains preserved as the first parent. Selected non-code configuration, docs, samples and the branding asset are retained.

The old `code-oss` gitlink is not copied because the release-candidate already contains the Code-OSS-derived source under `desktop/`.

## Security changes in this integration

- Sandbox launchers pass a minimal OS bootstrap environment plus explicit sandbox variables; they do not inherit the host environment wholesale.
- Linux bubblewrap clears inherited environment and does not re-share the host network namespace.
- macOS Seatbelt no longer grants unrestricted network outbound access to Tier 3 extensions.
- Windows AppContainer support fails closed if the native launcher is absent or invalid.
- Job Object-only execution is rejected for untrusted Tier 3; a Job Object is not an AppContainer isolation boundary.

## Windows AppContainer status

The Rust/C++ launcher files described in local Prompt 19.3/19.4 reports were not present on the published branch at integration time. Windows Tier 3 remains unavailable until native source is published, built by CI and exercised in a real Windows runtime isolation test. A green source-presence check is not runtime certification.

## Remaining release gates

- CI: clean install, typecheck, production build, tests, dependency audit.
- Windows extension security tests and native launcher compilation.
- Linux and macOS sandbox runtime verification.
- A real Code-OSS/Gulp desktop build. The existing packaging script can fall back to React `dist/index.html` if `desktop/out/main.js` is absent.
- Replace the placeholder release workflow before making a public release.

This integration changes GitHub source only; it does not deploy Firebase/GCP, modify cloud data, enable paid billing, or publish a release.
