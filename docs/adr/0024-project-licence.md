# ADR 0024: Project licence

Status: accepted (2026-12-12).

## Context

The repository is about to become public. Without a licence, nobody may use, copy or
modify the code, which defeats the point of publishing a self-hosted application. The
licence must be compatible with the third-party material the project redistributes:

- **Source Sans 3** (SIL Open Font License 1.1): the font files are bundled into the web
  build and the container image, unmodified.
- **Phosphor Icons** (MIT): the SVG path data is copied into `packages/icons/src/generated/`
  and committed (ADR 0023).

Every other runtime dependency is installed from npm, not committed. As of this ADR the
production dependency tree is permissive (MIT, ISC, Apache-2.0, BSD, 0BSD, Unlicense,
BlueOak-1.0.0, CC-BY-4.0 for caniuse data), with two exceptions that matter only when a
built image is redistributed: the `sharp` platform binaries (Apache-2.0 and
LGPL-3.0-or-later for libvips, via Next.js) and `elkjs` (EPL-2.0, via the Prisma CLI's
Studio).

## Decision

- OwnHealth is licensed under the **MIT License**. The text is in [`LICENSE`](../../LICENSE),
  with the copyright line `Copyright (c) 2026 Florian Löffler`.
- The root and every workspace `package.json`, private ones included, declare
  `"license": "MIT"`.
- The MIT licence covers the project's own code and documentation. Third-party material
  keeps its own licence and notice, listed in
  [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md).
- The web and tools images both copy `LICENSE` and `THIRD_PARTY_NOTICES.md`: each
  contains OwnHealth's code together with the font, the icon data or both.

### Compatibility

- **OFL-1.1:** permits bundling and redistributing the font with software under any
  licence, provided the font itself stays under the OFL with its copyright notice and
  licence text (conditions 2 and 5), is not sold by itself, and a modified version does
  not use the reserved name "Source". OwnHealth ships the files unmodified, does not
  relicense them, and carries the notice in `THIRD_PARTY_NOTICES.md`. Compatible.
- **Phosphor (MIT):** MIT into MIT; the condition is keeping Phosphor's copyright and
  permission notice, which `THIRD_PARTY_NOTICES.md` and the header of every generated
  icon module do. Compatible.

## Consequences

- Anyone may use, modify and redistribute OwnHealth, including commercially, with the
  copyright notice. There is no warranty.
- Adding or upgrading bundled third-party material still requires updating
  `THIRD_PARTY_NOTICES.md` (design system, “Font”; ADR 0023).
- A dependency under a copyleft or non-commercial licence that ends up in the client
  bundle or a committed file needs a new decision before it is added.
- The project publishes no container images. If it ever does, the image's notices must
  also cover `sharp`/libvips (LGPL-3.0-or-later), `elkjs` (EPL-2.0, tools image) and the
  Debian packages of the base image, not only the material listed today.
