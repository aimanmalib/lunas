# Contributing

Thanks for looking. Lunas is a hackathon build and a small project, so issues are more useful than large pull requests.

## Before you open a pull request

1. Node 22 (`nvm use`), then `npm ci`.
2. `bash scripts/gerbang-ujian.sh` must pass: lint, type check, unit and property tests, build.
3. Words shown to people go in `locales/en.json` and `locales/ms.json`; values that may change go in `config/lunas.toml`.
4. A change to how payments are matched needs a test in `packages/shared` and an ADR in `docs/decisions/`.
5. Testnet only. Do not add anything that sends mainnet funds, stores a customer's keys, or puts a language model in the money path.
6. Never commit secrets: `state/`, `.env*` and `*.ehpk` are ignored on purpose.

Numbers in documents come from `docs/measured.md` and the scripts that write it; please do not type them by hand.

By contributing you agree that your work is released under the MIT license and that you follow the
[Code of Conduct](CODE_OF_CONDUCT.md).
