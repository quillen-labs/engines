# Engine releases

Each engine has independent versions. Source tags use the short engine name followed by -v and the full npm version. The first public versions are stable 1.0.0 releases under the latest distribution tag. Future previews use next. Validate upgrades in a clean project before switching a production host.

Check the package version, tag, archive digest and corresponding changelog in release notes. The public source contains the code and build scripts for those releases. Browser integrations should pin the package and keep an earlier working lockfile to restore if an upgrade fails.

## Maintainers

The verification workflow has read-only access. Review the public tree, license provenance, consumer test report, exact archive digests and example page before approving each release. Ask the reporter before disclosing a reported issue. Never store npm access tokens in the source tree.
