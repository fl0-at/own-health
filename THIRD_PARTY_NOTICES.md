# Third-party notices

OwnHealth itself is licensed under the MIT License ([`LICENSE`](LICENSE)). This file lists
the third-party material it copies into its own source or serves as a separate asset: the
UI font and the icon path data below. Each entry names the material, its licence and where
it is used. Update this file whenever such material is added, upgraded or removed.

## Dependencies compiled into the application

The JavaScript the web app serves to browsers, and the server in the container image, are
also built from npm dependencies, chiefly React, React DOM and Next.js (MIT) and use-intl
with intl-messageformat and other FormatJS packages (MIT, BSD-3-Clause). They are not
copied into this repository: they are installed at build time from the lockfile, each with
its own licence file, and `pnpm licenses list --prod` lists them. The production tree is
under permissive licences, apart from the two packages named below. The project publishes
no built bundles or container images; whoever distributes a build should include the
notices of these dependencies with it.

If container images are ever published, their notices must also cover `sharp` and the
libvips binary it loads (Apache-2.0 and LGPL-3.0-or-later; a Next.js dependency), `elkjs`
(EPL-2.0; part of the Prisma CLI in the tools image) and the Debian packages of the base
image ([ADR 0024](docs/adr/0024-project-licence.md)).

## Source Sans 3 (UI font)

|                  |                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Font             | Source Sans 3, variable weight 200–900, upright (font version 3.052)                                                                        |
| Copyright        | © 2023 Adobe (http://www.adobe.com/), with Reserved Font Name ‘Source’                                                                      |
| Licence          | SIL Open Font License, Version 1.1 (`OFL-1.1`), full text below                                                                             |
| Package          | [`@fontsource-variable/source-sans-3`](https://fontsource.org/fonts/source-sans-3) 5.3.2 (Google Fonts build, attribution “Google Inc.”)    |
| Files shipped    | `source-sans-3-{latin,latin-ext,cyrillic,cyrillic-ext,greek}-wght-normal.woff2`, unmodified, served same-origin from `/_next/static/media/` |
| Where it is used | `apps/web/src/app/styles/base.css` (`@font-face`); see `docs/design-system.md`, “Font”                                                      |

The font files are redistributed unmodified, in the subsets the package publishes. The
copyright line above is the one embedded in the font files. The licence text below is
copied verbatim from the package's `LICENSE` file.

```text
Google Inc.

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## Phosphor Icons (UI icons)

|                  |                                                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Material         | SVG path data of the Phosphor icons listed in `packages/icons/scripts/icon-list.ts`, Regular weight and, for selected states, Fill                                                   |
| Copyright        | Copyright (c) 2023 Phosphor Icons                                                                                                                                                    |
| Licence          | MIT License (`MIT`), full text below                                                                                                                                                 |
| Package          | [`@phosphor-icons/core`](https://github.com/phosphor-icons/core) 2.1.1, a development dependency of the generator only; it is not shipped                                            |
| Files shipped    | The path data, copied unmodified into one module per icon under `packages/icons/src/generated/` and rendered as inline SVG in the HTML and JavaScript the web app serves same-origin |
| Where it is used | `apps/web/src/components/ui/icon.tsx`; see `docs/design-system.md`, “Icons”, and ADR 0023                                                                                            |

The licence text below is copied verbatim from the package's `LICENSE` file.

```text
MIT License

Copyright (c) 2023 Phosphor Icons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
