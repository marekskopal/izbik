# Changelog

All notable changes to Izbik. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
versions follow [semantic versioning](https://semver.org). Upgrading is described in
[docs/self-hosting.md](docs/self-hosting.md#upgrading); a release's notes say what to change in `.env`, if anything.

## [Unreleased]

## [0.8.2] - 2026-12-25

### Changed

- The 3D view runs on three.js 0.188, whose surfaces also reflect the light of the sky: most views are slightly
  brighter, black fronts and worktops look a little greyer, and mirrors are brighter with a visible horizon line. Night
  views look the same. three.js no longer includes the ambient occlusion of the presentation quality, so Izbik now
  brings its own copy of it.
- Dependency updates: FrankenPHP 1.14.3, pnpm 12.30 in the frontend image, Angular 22.3.4, marekskopal/router 2.0,
  phpseclib 4.0.5, svg2pdf.js 2.10, PHPStan 2.4.1, PHPUnit 13.5.5, angular-eslint 22.9, typescript-eslint 8.77,
  Playwright 1.66.

### Upgrading

- Nothing to change in `.env`: `make deploy` starts the new images.

## [0.8.1] - 2026-12-18

### Changed

- Dependency updates: FrankenPHP 1.14.2 with PHP 8.6.1, nginx 1.31.11, RabbitMQ 4.4.2, Node 26.15 and pnpm 12.29 in
  the frontend image, Angular 22.3, ngx-translate 18.2, Symfony 8.2, PHPStan 2.4, PHPUnit 13.5, Vitest 5.1.2,
  typescript-eslint 8.76, Mailpit 1.35 for development.

### Upgrading

- Nothing to change in `.env`: `make deploy` starts the new images.

## [0.8.0] - 2026-11-24

### Added

- The admin users list shows how many projects each user owns, and the page is wider so the table fits without
  scrolling.

### Changed

- Every user sees only their own projects, admins included. An admin no longer lists, opens or edits other users'
  projects (they answer 404 as for anyone else), no longer receives their live updates and no longer reads other
  users' furniture and model libraries. Admins still manage the users and the global catalogue.

### Upgrading

- Nothing to change in `.env`: `make deploy` starts the new images. An admin who worked on other users' projects can no
  longer reach them; their owners can export them (Download) if they need to hand them over.

## [0.7.0] - 2026-11-21

### Changed

- The backend runs on PHP 8.6 (FrankenPHP 1.14.0), up from 8.5. Its image now installs the `mbstring` extension, which
  the PHP 8.6 images no longer include.

### Upgrading

- Nothing to change in `.env`: `make deploy` starts the new images. To lint or test the backend on the host, you need
  PHP 8.6 with the `mbstring` extension.

## [0.6.1] - 2026-11-19

### Changed

- Dependency updates: FrankenPHP 1.13.6 with PHP 8.5.13, nginx 1.31.9, RabbitMQ 4.4.1, pnpm 12.21 in the frontend
  image, PHPStan 2.3.7, PHPUnit 13.4.8, angular-eslint 22.8, typescript-eslint 8.73, Vitest 5.1.1, Mailpit 1.34 for
  development.

### Security

- The frontend's build tooling uses minimatch 11.0.9, which fixes a denial of service through glob pattern amplification.

## [0.6.0] - 2026-11-14

### Added

- Trowelled plaster: a concrete-look screed or microcement without joints, drawn as one seamless patch with trowel
  strokes and sandy patches, seeded in grey, light grey and anthracite. It is counted by area in the quantities.

### Changed

- The backend logs through Tracy: errors and exceptions still go to the container log, and also to `log/` on the host
  (`error.log`, `warning.log`, … and an HTML page with the stack trace per exception). PHP warnings and notices are
  turned into exceptions.
- The database is MariaDB 12.3 (LTS), up from 11.8.
- Dependency updates: Node.js 26 (LTS) and pnpm 12.19 in the frontend image, Angular 22.2.6, jsdom 31.

### Upgrading

- The `db` service moves to MariaDB 12.3 and upgrades the data of 11.8 on its first start (`MARIADB_AUTO_UPGRADE`).
  There is no way back to 11.8 with the same data, so run `make backup` before upgrading. Should the backend stay
  unhealthy after the database restarted, restart it: `docker compose restart backend`.
- Developing on the host needs Node.js 26.

## [0.5.0] - 2026-11-10

### Changed

- Account mail (password reset, email verification) goes through a background job queue on RabbitMQ, a new service of
  the stack: a mail the mail server refuses is tried again 5 times, a minute apart, and a slow mail server no longer
  holds a web worker. A request that fails sends no mail. Without RabbitMQ (`RABBITMQ_HOST` empty) mail is sent after
  the request as before.
- MCP: the server runs on version 0.10 of the MCP PHP SDK. Tool arguments keep their JSON types, so an empty object
  has to be sent as `{}`, not `[]`, and a session belongs to the user and client that opened it.
- Dependency updates: Angular 22.2.5 and pnpm 12.18 in the frontend image.

### Upgrading

- The stack has a new `rabbitmq` service and volume, started by `make deploy` (or `make up`), which first adds a random
  `RABBITMQ_PASSWORD` to `.env`. Upgrade through make rather than a bare `docker compose up`: the broker keeps the
  password it first started with.
- MCP sessions opened before the upgrade are refused once; clients reconnect by themselves.

## [0.4.0] - 2026-11-07

### Added

- A modern kitchen catalogue: handle positions on fronts (edge pulls and bars at the top, bottom or side), steam oven
  and coffee machine fronts with black, white, steel or retro finishes, a sink's drainer side, round range hoods and
  stepped or pyramid canopies, waterfall ends on the straight and L-shaped worktops, and sinks and hobs cutting their
  holes in the worktop under them (sinks with real basins).
- Seating and lighting: a shell chair, chairs and tables with seats and legs in their own materials, oval tables and
  pedestal bases, bar stool options, pendant clusters, cone, teardrop, disc and wire-cage shades, and LED strips shining
  up as a cove or out, which switches can control and the electrical schedule counts.
- 20 materials: stained oak lacquers, painted brick, strip and long metro tiles, compact worktops, smoky glass,
  upholstery colours and fluted panels.
- Room zones: another floor material over part of a room, and dropped ceilings (a bulkhead over a kitchen run) over
  part of its ceiling, over REST and MCP (`add_room` / `update_room`), counted in the quantities.
- Wall finish bands on a stretch of a wall face (`from` / `to` along the wall: a splashback behind one room's run of a
  shared wall), and window reveals lined on the room's side with the band there.
- MCP: `get_floor` for one room (`roomId`) of a big floor; `list_furniture_definitions` gives each definition's
  catalogue and material slots and filters by catalogue.

### Changed

- The kitchen cabinets, worktops, sink, hob, hood, pendants, bar stool and dining furniture seeds gained options; their
  existing items look as before.

## [0.3.0] - 2026-11-05

### Added

- English and Czech: the app, its emails and the API's messages in either language, chosen on the account page (pages
  without an account have a language switch, the shared viewer follows the browser). The seeded furniture, materials
  and example projects are translated; dates and numbers follow the language.
- DXF import: walls and openings from an ASCII DXF plan among the project files, the layers picked and the result
  previewed in the underlay panel, over REST or MCP (`inspect_dxf`, `import_dxf`).
- PDF plans as underlays: a page of a PDF project file can be laid under a floor (a page picker for multi-page PDFs);
  agents read PDF pages through `get_project_file` and lay them with `set_floor_underlay`.
- Switches link to the lights they control: dashed links on the electrical plan (viewer and PDF), lighting circuits
  in the electrical schedule, picked with `L` or the inspector's Pick lights, and `controls` in MCP `add_item` /
  `update_item`.
- Hinges for windows, garage doors and every door frame: barrel, concealed and strap hinges drawn in 3D, a new `Steel`
  door frame style, and a double door's passive leaf opening after the active one. The elevations mark the hinges.

### Changed

- The backend image includes poppler and DejaVu fonts (for PDF underlays); the published images have them, a build
  from source picks them up with `make up`.
- Dependencies updated (minor and patch releases).

## [0.2.0] - 2026-11-04

### Added

- Project files: download a project with its files and models as one zip (or the JSON alone) from its page, and
  import one as a new project from the projects page, over REST or MCP, or with `make export-project` /
  `make import-project`.
- Cupboard doors hang on concealed hinges (or butt hinges), drawn in 3D and moving as the door opens.

### Fixed

- A deleted project is reported as deleted even when some of its stored files cannot be removed.

### Changed

- Dependencies updated (minor and patch releases).

## [0.1.0] - 2026-11-04

The first public beta, for running on a server of your own.

### Added

- 3D designer for flats and houses: floors, walls (curved too), rooms, doors, windows, stairs, roofs, voids, railings,
  plots with sloping terrain, furniture from parametric definitions and product models, materials and finishes,
  lighting, variants, a walkthrough, saved views, share links, review comments, versions, plans, elevations, sections
  and façades as PDF, a cut list, room and electrical schedules, quantities with costs, and an MCP server for AI agents.
- Start from an example: a copy of the demo flat, opened at its tour (`make example-models` adds its CC0 models).
- First steps guide on an empty floor, a shortcuts overlay (`?`) and a message where the browser lacks WebGL 2.
- Accounts on a self-hosted server: sign-up closed unless `SIGN_UP_ENABLED=1`, admins add users and set passwords,
  `make reset-password`, users delete their own account.
- Production setup: published images on GHCR (`make deploy`, `IZBIK_VERSION`), `make backup` / `make restore` for
  the database and the stored files, a nonce-based Content-Security-Policy, and a
  [self-hosting guide](docs/self-hosting.md).
- For contributors: CONTRIBUTING.md, SECURITY.md, issue and pull request templates, a browser smoke test in CI
  (`make smoke`) and *Report a problem* in the app's header.

### Changed

- `make env` gives a new `.env` random database and MinIO passwords.
- `BACKEND_CORS_ALLOWED_ORIGIN` defaults to empty (no cross-origin calls). Clear `*` in an existing `.env`.

[Unreleased]: https://github.com/marekskopal/izbik/compare/v0.8.2...HEAD
[0.8.2]: https://github.com/marekskopal/izbik/compare/v0.8.1...v0.8.2
[0.8.1]: https://github.com/marekskopal/izbik/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/marekskopal/izbik/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/marekskopal/izbik/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/marekskopal/izbik/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/marekskopal/izbik/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/marekskopal/izbik/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/marekskopal/izbik/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/marekskopal/izbik/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/marekskopal/izbik/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/marekskopal/izbik/releases/tag/v0.1.0
