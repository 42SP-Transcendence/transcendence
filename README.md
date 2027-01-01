_This project has been created as part of the 42 curriculum by jucoelho, galves-a, eduribei, vinda-si, dajesus._

# Observatório

## Description

Observatório is a citizen observatory for São Paulo buses. It collects vehicle positions from the SPTrans Olho Vivo API, compares them with the official GTFS schedule, and turns a passenger's wait into a report they can use in a 156 complaint or a public information request (LAI).

Observations, estimates and data gaps are always kept apart: a bus missing from the API is never reported as a trip that did not happen.

## Instructions

### Prerequisites

- Docker with Docker Compose v2
- For local development: Node.js 22 and pnpm 10 (`corepack enable`)

### Run with Docker

```bash
cp .env.example .env
docker compose up --build
```

Open https://localhost:8443. The certificate is self-signed and generated on first start, so the browser asks you to accept it once.

The whole stack starts without an Olho Vivo token, but the collector only polls the API once `SPTRANS_API_TOKEN` is set in `.env`. Without it, the collector logs that collection is off and keeps maintaining the `vehicle_positions` partitions. `OLHO_VIVO_MAX_REQUESTS_PER_SECOND` limits the requests sent to the Olho Vivo API, 5 by default. With more than 60 active collections, the collector asks `/Posicao` for the whole city once per round instead of one `/Posicao/Linha` per collection. To get a token, create an account in the [SPTrans developer area](https://www.sptrans.com.br/desenvolvedores/) and register an application; approval takes one to two days.

Login with the 42 is off until `FORTYTWO_CLIENT_ID` and `FORTYTWO_CLIENT_SECRET` are set in `.env`; the button on `/entrar` then explains that it is unavailable. To turn it on, register an application in the 42 intranet (Settings → API → Register a new app) with `https://localhost:8443/api/auth/42/callback` as the redirect URI, the default `FORTYTWO_REDIRECT_URI`. A 42 login links to the existing account with the same e-mail, or creates an account without a password. Sign-up does not verify e-mails, so linking removes that account's password and ends its open sessions.

### Local development

```bash
pnpm install
pnpm dev
```

| Command                     | What it does                                                                  |
| --------------------------- | ----------------------------------------------------------------------------- |
| `pnpm build`                | Builds every app and package with Turborepo                                   |
| `pnpm lint`                 | Runs ESLint in every workspace                                                |
| `pnpm typecheck`            | Type-checks every workspace                                                   |
| `pnpm test`                 | Runs the test suites                                                          |
| `pnpm format`               | Formats the repository with Prettier                                          |
| `pnpm knip`                 | Lists unused files, exports and dependencies                                  |
| `pnpm gtfs:import <folder>` | Imports an extracted GTFS feed (build first)                                  |
| `pnpm lines:sync <line>...` | Syncs lines with the Olho Vivo API, or all of them with `--all` (build first) |

### Import the GTFS schedule

The planned schedule comes from the SPTrans GTFS feed, published in the SPTrans developer area and mirrored by the [Mobility Database](https://mobilitydatabase.org) as `mdb-8`. Extract the ZIP into a folder and import it into the Docker database:

```bash
docker compose up -d migrate
docker build --target builder --build-arg APP=collector -t transcendence-collector .
docker run --rm --network transcendence_default --env-file .env -v /path/to/gtfs:/gtfs:ro -w /repo/apps/collector transcendence-collector node dist/modules/gtfs/presentation/import-gtfs.command.js /gtfs
```

The import reads `routes`, `calendar`, `stops`, `trips`, `stop_times` and `frequencies`, and prints the rows read and imported per file:

- Rows with an invalid or unknown value are skipped and listed with their line number.
- A missing file or required column rejects the whole feed: the command exits with code 1 and the current schedule stays as it was.
- An accepted feed replaces the schedule in one transaction and is recorded in `gtfs_feeds` by the SHA-256 of its files. Importing the same files again reuses that version.
- `shapes.txt` is not imported.

### Sync the lines with the Olho Vivo API

A line can only be monitored after its variants (one per direction) are in `line_variants`, which links the GTFS route to the Olho Vivo code. Run the sync after every GTFS import, with `SPTRANS_API_TOKEN` set in `.env`. Try one line first:

```bash
docker run --rm --network transcendence_default --env-file .env -w /repo/apps/collector transcendence-collector node dist/modules/lines/presentation/sync-line-variants.command.js 8000-10
```

Replace the line with `--all` to sync every bus route. The command makes at most one search per second, saves everything at the end in one transaction and can be repeated:

- A variant keeps its id when SPTrans changes its code, and no variant is ever deleted. `last_seen_at` is the start of the last sync that found it.
- A line that fails, is not found or conflicts with another one keeps its stored data.
- The run stops early when the token is refused or five searches fail in a row, and saves what it had already found.
- The report shows the variants created, updated and unchanged, and the lines not found, circular or failed. The command exits with code 1 when a line failed, the run stopped early or no bus route was imported.

### Collector capacity

`COLLECTOR_MAX_ACTIVE_DIRECTIONS` is how many line directions can be collected on the same day, 150 by default. At the limit, a request for a new direction is refused; directions already collected are still accepted.

### Repository layout

| Path               | Contents                                               |
| ------------------ | ------------------------------------------------------ |
| `apps/web`         | Next.js frontend with server-side rendering            |
| `apps/api`         | NestJS API                                             |
| `apps/collector`   | NestJS worker that collects Olho Vivo data             |
| `packages/core`    | Pure TypeScript domain shared by the api and collector |
| `packages/schemas` | Zod schemas shared by frontend and backend validation  |
| `packages/ui`      | Design system                                          |
| `packages/config`  | Shared TypeScript and ESLint configuration             |
| `infra/nginx`      | Reverse proxy that terminates HTTPS                    |

## Team Information

| Member   | Login      | Roles                                   |
| -------- | ---------- | --------------------------------------- |
| Eduardo  | `eduribei` | Product Owner, Developer                |
| Júlia    | `jucoelho` | Project Manager, Developer              |
| Daniel   | `dajesus`  | Project Manager (to confirm), Developer |
| Gyasmin  | `galves-a` | Technical Lead / Architect, Developer   |
| Vinícius | `vinda-si` | Developer                               |

## Project Management

To be completed: task distribution, meetings, tools and communication channels.

## Technical Stack

| Layer    | Technology                                                   |
| -------- | ------------------------------------------------------------ |
| Frontend | Next.js 16, React 19, Tailwind CSS 4                         |
| Backend  | NestJS 12                                                    |
| Database | PostgreSQL 17                                                |
| Tooling  | pnpm workspaces, Turborepo, TypeScript 6, ESLint 9, Prettier |
| Runtime  | Docker Compose, nginx (TLS)                                  |

## Database Schema

PostgreSQL 17, managed with Prisma. The source of truth is [`packages/database/prisma/schema.prisma`](packages/database/prisma/schema.prisma) and the migrations next to it. The 24 tables fall into six groups:

| Group         | Tables                                                                                                | Filled by                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Accounts      | `users`, `sessions`, `line_follows`                                                                   | Sign-up, login and line follows                               |
| GTFS schedule | `gtfs_feeds`, `routes`, `calendars`, `trips`, `stops`, `stop_times`, `frequencies`                    | GTFS import                                                   |
| Collection    | `line_variants`, `monitoring_requests`, `collection_jobs`, `collection_attempts`, `vehicle_positions` | Monitoring requests and the collector, from the Olho Vivo API |
| Assessment    | `scheduled_bands`, `scheduled_stop_offsets`, `band_assessments`                                       | The collector when a collection starts, then the comparison   |
| Reports       | `wait_reports`, `dossiers`, `complaint_protocols`                                                     | Passengers                                                    |
| Open data     | `districts`, `sp156_complaints`, `route_districts`                                                    | SP156 and district imports                                    |

```mermaid
erDiagram
    users ||--o{ sessions : logs_in
    users ||--o{ line_follows : follows
    users ||--o{ monitoring_requests : asks
    users ||--o{ wait_reports : reports
    routes ||--o{ trips : has
    calendars ||--o{ trips : runs
    trips ||--o{ stop_times : stops
    stops ||--o{ stop_times : served
    trips ||--o{ frequencies : headways
    routes ||--o{ route_districts : crosses
    districts ||--o{ route_districts : contains
    districts ||--o{ sp156_complaints : receives
    line_variants ||--o{ monitoring_requests : requested
    line_variants ||--o{ collection_jobs : collected
    line_variants ||--o{ wait_reports : waited
    collection_jobs ||--o{ monitoring_requests : serves
    collection_jobs ||--o{ collection_attempts : polls
    collection_jobs ||--o{ vehicle_positions : stores
    collection_attempts ||--o{ vehicle_positions : returns
    collection_jobs ||--o{ scheduled_bands : freezes
    collection_jobs ||--o{ scheduled_stop_offsets : freezes
    collection_jobs ||--o{ band_assessments : assessed
    collection_jobs ||--o{ dossiers : evidence
    wait_reports ||--o| dossiers : becomes
    dossiers ||--o{ complaint_protocols : filed
    gtfs_feeds ||--o{ collection_jobs : schedules
    gtfs_feeds ||--o{ band_assessments : schedules
    gtfs_feeds ||--o{ dossiers : schedules

    users {
        uuid id PK
        text email UK
        text password_hash
        text fortytwo_id UK
        text display_name
        role role
        locale locale
        timestamptz created_at
        timestamptz suspended_at
        timestamptz deleted_at
    }
    sessions {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz created_at
        timestamptz expires_at
    }
    line_follows {
        uuid user_id PK, FK
        text route_id PK
        timestamptz created_at
    }
    gtfs_feeds {
        smallint id PK
        text content_hash UK
        date valid_from
        date valid_to
        timestamptz imported_at
    }
    routes {
        text route_id PK
        text short_name
        text long_name
        smallint route_type
    }
    calendars {
        text service_id PK
        boolean monday
        boolean tuesday
        boolean wednesday
        boolean thursday
        boolean friday
        boolean saturday
        boolean sunday
        date start_date
        date end_date
    }
    trips {
        text trip_id PK
        text route_id FK
        text service_id FK
        smallint direction_id
        text headsign
    }
    stops {
        bigint stop_id PK
        text name
        float lat
        float lon
    }
    stop_times {
        text trip_id PK, FK
        int stop_sequence PK
        bigint stop_id FK
        int arrival_offset_secs
    }
    frequencies {
        text trip_id PK, FK
        int start_secs PK
        int end_secs
        int headway_secs
    }
    line_variants {
        uuid id PK
        text route_id
        smallint direction_id
        int olho_vivo_cl UK
        text lt
        smallint tl
        text terminal_main
        text terminal_secondary
        timestamptz last_seen_at
    }
    monitoring_requests {
        uuid id PK
        uuid user_id FK
        uuid line_variant_id FK
        date operating_day
        uuid collection_job_id FK
        timestamptz created_at
    }
    collection_jobs {
        uuid id PK
        uuid line_variant_id FK
        date operating_day
        job_status status
        int interval_secs
        timestamptz started_at
        timestamptz finished_at
        smallint gtfs_feed_id FK
    }
    scheduled_bands {
        uuid job_id PK, FK
        int band_start_secs PK
        int band_end_secs
        int scheduled_headway_secs
        int expected_count
    }
    scheduled_stop_offsets {
        uuid job_id PK, FK
        int stop_sequence PK
        bigint stop_id
        int arrival_offset_secs
        float lat
        float lon
    }
    collection_attempts {
        bigint id PK
        uuid job_id FK
        timestamptz requested_at
        text reference_hr
        collection_outcome outcome
        smallint http_status
        int latency_ms
        int vehicle_count
        jsonb raw_response
    }
    vehicle_positions {
        bigint id PK
        uuid job_id FK
        bigint attempt_id FK
        text vehicle_prefix
        timestamptz observed_at
        float lat
        float lon
        boolean accessible
    }
    band_assessments {
        bigint id PK
        uuid job_id FK
        int band_start_secs
        int band_end_secs
        int scheduled_headway_secs
        int max_observed_gap_secs
        int observed_count
        int expected_count
        decimal coverage_ratio
        verdict verdict
        text method_version
        smallint gtfs_feed_id FK
    }
    wait_reports {
        uuid id PK
        uuid user_id FK
        uuid line_variant_id FK
        bigint stop_id
        timestamptz started_at
        timestamptz ended_at
        wait_outcome outcome
        timestamptz created_at
    }
    dossiers {
        uuid id PK
        uuid wait_report_id FK, UK
        uuid collection_job_id FK
        text method_version
        smallint gtfs_feed_id FK
        jsonb evidence_snapshot
        timestamptz created_at
    }
    complaint_protocols {
        uuid id PK
        uuid dossier_id FK
        protocol_channel channel
        text protocol_number
        date registered_at
        date answered_at
        timestamptz reminder_sent_at
    }
    districts {
        smallint id PK
        text name UK
        text subprefecture
        jsonb geometry
    }
    sp156_complaints {
        bigint id PK
        text source_period
        smallint district_id FK
        complaint_kind kind
        date opened_at
        date closed_at
        text status
        text channel
        float lat
        float lon
    }
    route_districts {
        text route_id PK, FK
        smallint district_id PK, FK
    }
```

`line_follows.route_id`, `line_variants.route_id`, `wait_reports.stop_id` and `scheduled_stop_offsets.stop_id` hold GTFS identifiers without a foreign key.

### Frozen schedule

The GTFS tables only hold the current feed. When the collector claims a collection for the first time, it copies from that feed, in the same transaction, what the calculation needs: the feed id in `collection_jobs.gtfs_feed_id`, the frequency bands of the line direction in `scheduled_bands` and its stops with coordinates in `scheduled_stop_offsets`. It uses the first trip of the line direction, by `trip_id`, whose service runs on that day. The calculation and the dossier read only this copy, so a GTFS import made after a collection started does not change that day.

### Collection outcomes

Each poll of the Olho Vivo API is stored in `collection_attempts` with one outcome. The dossier uses it to say whose gap a missing stretch is.

| Outcome              | Meaning                                                                                                         | Whose gap                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `ok`                 | Valid answer with buses, the newest position at most 3 minutes old                                              | —                                   |
| `stale`              | Valid answer, but the newest position is more than 3 minutes old                                                | SPTrans                             |
| `empty`              | Valid answer with no buses on the line                                                                          | — (it is an observation, not a gap) |
| `auth_failed`        | The token or the session was refused                                                                            | Ours (configuration)                |
| `source_unavailable` | SPTrans down or slow: HTTP 5xx or 429, timeout, network error, open circuit breaker, or a body that is not JSON | SPTrans                             |
| `collector_failed`   | Our side failed: an unexpected 4xx, an answer we cannot map, or an error in our code                            | Ours                                |

`http_status` is kept whenever there was an HTTP answer.

## Features List

To be completed as features are implemented.

## Modules

To be completed with the chosen modules, points and justifications.

## Individual Contributions

To be completed by each team member.

## Resources

- [SPTrans Olho Vivo API](https://www.sptrans.com.br/desenvolvedores/api-do-olho-vivo-guia-de-referencia/)
- [GTFS Schedule Reference](https://gtfs.org/documentation/schedule/reference/)
- [Next.js documentation](https://nextjs.org/docs)
- [NestJS documentation](https://docs.nestjs.com)
- [Turborepo documentation](https://turborepo.com/docs)

### Use of AI

AI was used to scaffold the monorepo (workspace, tooling, Docker and nginx configuration) and to draft the architecture documentation. Every generated file was reviewed by the team.
