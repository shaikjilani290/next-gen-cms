# YourCMS — Architecture

```mermaid
flowchart LR
  U[Visitor browser] --> N[Nginx reverse proxy]
  N --> W[Next.js app (apps/web)]
  N --> A[NestJS API (apps/api)]
  W -->|SSR fetch| A
  A --> M[(MySQL 8)]
  A --> R[(Redis)]
  A --> Q[[BullMQ queues]]
  Q --> K[Worker (apps/worker)]
  K --> M
  A --> S[(Storage: local / S3)]
```

See `docs/ARCHITECTURE.md` for the detailed diagrams and package responsibilities.
