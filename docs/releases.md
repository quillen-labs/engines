# Engine releases

Each engine has its own versions and source tags, for example `draw-v1.0.1`. The first stable release was 1.0.0. Version 1.0.1 updates documentation. Compare its packaged runtime files against 1.0.0 before approving it. Check the per-engine changelog, archive digest and corresponding source in the release notes.

## Installing a release

Use `npm i @quillen-labs/draw`, `npm i @quillen-labs/text` or `npm i @quillen-labs/flow` in a new project. To request the current stable tag explicitly in an existing project, append `@latest` to the package name. Review compatibility and commit your updated lockfile. A normal install with an existing lockfile can keep an earlier version. Keep the last working lockfile and package manifest for rollback.

## Maintainer setup

Use the [npm trusted publisher settings](https://docs.npmjs.com/trusted-publishers/) for **each** package. Set GitHub owner `quillen-labs`, repository `engines`, workflow filename `stage.yml` and environment `npm-stage`. Grant **stage only**. Leave direct publishing and dist-tag management disabled. Require two-factor authentication for approval. Do not add a registry token to the repository, environment or workflow.

Protect `main` and review changes to workflow files, dependencies and build scripts. Configure the GitHub environment `npm-stage` with a deployment rule allowing only the `main` branch. Require a release reviewer where available. The final approval is always a separate action on npm. Use GitHub-hosted runners for both jobs. The verification job can read the repository. Only the staging job has OIDC permission. It downloads the verified tarball without checking out the repository or running package scripts.

## Verify and stage one engine

1. Review the public source, licenses, notices, changelog, examples and workflow. Obtain permission before disclosing a reported issue. Check the intended version is newer than the current stable release and absent from the registry and pending stages. This workflow targets stable releases only. Keep previews on `next` outside this workflow.
2. In a clean checkout of the reviewed public commit, use Node 22.24.0 and npm 11.15.0. Run `npm ci --ignore-scripts`, `npx playwright install --with-deps chromium firefox webkit`, `npm run build` and `npm test`. Review the consumer results and archive contents. Record the full public commit SHA and the intended package's SHA-256 from `dist/manifest.json`. Check the digest independently against the corresponding `.tgz`.
3. In GitHub Actions, run **Stage a stable npm release** on `main`. Enter the engine, plain version such as `1.0.1`, full lowercase commit SHA and lowercase SHA-256. Leave **stage** unchecked for a rehearsal. The workflow rebuilds all packages, tests the examples, checks the chosen archive and performs an npm dry run.
4. After verification, dispatch again with the same reviewed inputs and **stage** checked. If the branch has advanced, review the new commit first. Check the run summary and environment approval. The staging job rechecks the digest, package identity and repository, then requests public access, the `latest` tag and provenance using `npm stage publish`. Provenance uses a public transparency log. Record the stage ID from the log. The package is still pending approval.

## Approve and verify

Follow [npm staged publishing](https://docs.npmjs.com/staged-publishing/). In a clean directory, use `npm stage download <stage-id>` as an authorised maintainer. Check the downloaded archive against the independent SHA-256, review its contents and confirm the intended package, version, tag, repository and run. Reject mismatches. Approve only that stage on npm with two-factor authentication. If a run fails or the result is unclear, check pending stages and registry versions before retrying. Never switch to a direct publish to resolve a failed stage.

Verify `npm view @quillen-labs/draw@latest version dist.integrity` for the relevant engine, compare the SHA-512 integrity with the reviewed manifest and check provenance on npm. Test the short install command and the example in a fresh compatible project. Confirm the engine's Git tag points to the reviewed commit and the release notes include its digest. Repeat independently for the other engines.
