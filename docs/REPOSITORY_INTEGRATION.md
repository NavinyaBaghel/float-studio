# FLOAT Repository Integration

**Status:** Draft integration branch; not merged to `main`.
**Integration branch:** `integration/float-mainline-20261218`
**Main first parent:** `e738495e7462756b0020bee0a0c231b12f8ca1b5`
**Release-candidate second parent:** `6c8b838ed08bf86846189fce65264a90e5ed9d76`

## Why this migration exists

The published `main` and `release-candidate/phase17-18-20261206` refs have unrelated Git histories. GitHub's compare endpoint reports no common ancestor, so a normal feature-branch PR cannot represent the migration.

At the inspected refs:

| Inventory | `main` | Release candidate |
|---|---:|---:|
| Tracked blobs | 152 | 8,888 |

The trees contain 61 shared file paths: 1 identical and 60 with different contents. There are 91 blob paths only on `main`, plus a Code-OSS gitlink. The release-candidate tree contains 8,827 blob paths not present on `main`.

## Integration strategy

This branch is based on a two-parent Git commit:

1. First parent: the existing `main` tip. This establishes a valid PR base and preserves the current default-branch history.
2. Second parent: the existing release-candidate tip. This preserves that branch's full implementation history.
3. Resulting tree: use the release-candidate version for shared paths, retain every main-only file and the main-only `code-oss` gitlink, and add this migration record and CI workflow.

No branch is force-pushed or deleted. `main` remains the default branch until the PR is reviewed and merged.

## What this does and does not certify

This is a source-control consolidation, not a release certification. The CI workflow is extended to run on integration and release-candidate pushes, runs the Linux repository verification, and runs the extension-security suite on Windows.

The latest Prompt 19.3/19.4 work described in local reports was not present in the published release-candidate tree when this integration was prepared. In particular, the reported Rust/C++ native launcher source and updated 392-test security suite were not available at the published branch paths. This PR therefore does **not** claim those local changes are included or verified.

The Windows native launcher job is conditional on `src/extensions/security/native/Cargo.toml` being committed. Windows Tier 3 AppContainer isolation remains unverified until that source is published, the job builds it, and a real Windows runtime test demonstrates the isolation boundary. Job Objects alone are not equivalent to AppContainer.

## Known follow-up gates

- Publish and review the latest local Prompt 19 security changes.
- Confirm the exact test inventory and skipped-test treatment from the committed tree.
- Build and execute the Windows native launcher on a Windows runner.
- Verify Linux and macOS sandbox runtime behavior on their supported runners.
- Verify that the packaged desktop release actually launches the Code-OSS workbench. The current packaging code can fall back to the React `dist/index.html` if `desktop/out/main.js` is absent.
- Review the legacy Code-OSS gitlink and one-off fix scripts retained from `main`; clean them up only in separately reviewed commits.

## No cloud or billing mutations

This migration changes GitHub source-control state only. It does not deploy Firebase/GCP resources, modify cloud data, enable paid billing, or publish a product release.
