# Bundled Filament RFID Library License & Provenance

The files in this directory (`catalog.json`, `dumps.bin`, `dumps-extra.bin`) are derived from upstream [`queengooborg/Bambu-Lab-RFID-Library`](https://github.com/queengooborg/Bambu-Lab-RFID-Library) and redistributed under the **GNU General Public License v3.0 (GPL-3.0)** — see [`LICENSE`](./LICENSE) in this directory for the full license text.

## Modifications

- Upstream tag dumps and metadata are validated (BCC, Sector 0 access bits, HKDF-SHA256 derived keys, RSA signature presence) and repacked into compact binary bundles (`dumps.bin`, `dumps-extra.bin`) with an indexed `catalog.json` manifest by `scripts/build-library.mjs`.
- The exact upstream repository, commit hash, and commit timestamp used to generate the current pack are recorded in `catalog.json` (`sourceRepo`, `sourceCommit`, `sourceCommitDate`).
