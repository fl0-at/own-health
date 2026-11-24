# Mobile application — not implemented

This directory marks the place of the OwnHealth Android app (React Native with Expo
tooling). **It contains no code. There is no mobile functionality yet.**

Why it is empty, which boundaries already apply to it, and how it will be built are recorded
in [ADR 0007](../../docs/adr/0007-mobile-boundary-and-build-strategy.md). In short:

- The app may depend only on `@ownhealth/contracts` and `@ownhealth/domain`.
- It never imports `@ownhealth/database`, Prisma, server secrets or Node-only modules, and
  never connects to PostgreSQL. It uses `/api/v1`.
- Builds are local (`expo run:android` with a development client). No Expo account, EAS
  Build or EAS Update.

The requirements are in [`docs/SPEC.md`](../../docs/SPEC.md) §3.3, §5.3, §7 and §8; the work
is milestone 3 of §15.
