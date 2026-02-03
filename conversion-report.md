# tRPC to Encore.ts Migration Analysis: `operator` Repository

**Date:** 2026-01-31
**Author:** Manus AI

## A. Executive Summary

This report provides a deep, repository-grounded analysis of migrating the `operator` application from its current tRPC-based mutation layer to Encore.ts. The analysis concludes that a migration is not only feasible but also recommended. The current architecture, which leverages a local-first approach with TanStack DB and Electric SQL, is only loosely coupled to tRPC, making a replacement straightforward.

- **Repo Reality**: The `operator` repository is a modern, local-first, full-stack TypeScript application. It uses TanStack Start, Drizzle ORM, and Electric SQL for real-time data synchronization. It is not a simple client-server application.

- **tRPC Coupling Level**: **Medium but shallow**. tRPC is not deeply embedded in the UI. Its usage is confined to a single abstraction layer within TanStack DB collection callbacks, serving as a mutation-only API. No React Query hooks or complex tRPC features are used, significantly simplifying replacement.

- **Encore.ts Fit**: **Excellent**. Encore.ts can replicate all necessary patterns used by the current tRPC implementation, including database transactions, auth handling, and—most critically—the PostgreSQL transaction ID generation required for Electric SQL's optimistic update coordination. Encore's infrastructure-as-code and service-oriented model offer a clear path for future scalability.

- **Top Risks**: The highest-rated risks are related to the **migration process itself**, not technical incompatibility. These include breaking API contracts during the transition, ensuring the new auth handler is secure, and managing concurrent development. All identified risks are manageable with the recommended incremental approach.

- **Recommendation**: We strongly recommend **Option B: Incremental Replacement**. This strategy involves migrating one tRPC router at a time to an Encore service. This approach provides the best balance of risk, effort, and time-to-value, allowing for a safe, phased rollout with clear rollback capabilities at each step. A full, big-bang replacement is deemed too risky, while hybrid models introduce unnecessary long-term complexity.

- **Concrete Next Step**: The immediate next step should be to implement **Slice 1** of the migration plan: a proof-of-concept that sets up the Encore environment and migrates the simplest router (the `users` router). This will validate the core architectural assumptions and provide the team with hands-on experience with Encore's development workflow.


## B. Repo Topology Map

The `operator` repository is a modern, full-stack, local-first TypeScript application built with the TanStack ecosystem. It is structured as a single application, not a monorepo, and leverages a sophisticated stack to enable real-time, optimistic UI updates.

### Core Architecture

The application's architecture is designed around a **local-first paradigm**, where the UI interacts primarily with a local database (TanStack DB backed by IndexedDB), which is then synchronized with a remote PostgreSQL database via Electric SQL. This results in a highly responsive user experience where UI updates are immediate.

- **Frontend**: The frontend is built with **React 19** and **TanStack Router** for navigation. UI components do not fetch data directly but instead subscribe to live queries from **TanStack DB** collections.
- **Backend**: The backend is powered by **TanStack Start**, a Vite-based React framework that provides server-side rendering and API route handling. API logic is implemented using **tRPC** for mutations and simple HTTP handlers for Electric SQL's shape proxy routes.
- **Database & Sync**: Data is stored in **PostgreSQL** and managed with the **Drizzle ORM**. **Electric SQL** provides the real-time synchronization layer, using logical replication to stream database changes to the client.

### Tooling and Configuration

The repository is well-structured and uses modern tooling to manage its development lifecycle.

| Aspect | Tool / Configuration | File Path |
|---|---|---|
| **Package Manager** | pnpm | `pnpm-lock.yaml` |
| **Build System** | Vite | `vite.config.ts` |
| **TypeScript Config** | tsconfig.json | `tsconfig.json` |
| **Linting & Formatting** | ESLint, Prettier | `eslint.config.mjs`, `.prettierrc` |
| **Database ORM** | Drizzle ORM | `drizzle.config.ts` |
| **Deployment** | SST (Serverless Stack) | `sst.config.ts` |
| **Containerization** | Docker Compose | `docker-compose.yaml` |

### Key Directories and Entrypoints

The project structure clearly separates concerns between the frontend, backend, database, and configuration.

- **`src/`**: The main application source code.
  - **`src/routes/`**: Defines the application's routes using TanStack Router's file-based routing. This includes UI components and API endpoints.
    - **`src/routes/api/trpc/$.ts`**: The main entrypoint for all tRPC mutations. It combines the individual routers into a single `appRouter`.
    - **`src/routes/api/{projects,todos,users}.ts`**: These are the shape proxy routes that handle authentication and data filtering for Electric SQL's real-time sync.
  - **`src/lib/`**: Contains shared libraries and utilities.
    - **`src/lib/trpc/`**: Home to the tRPC router definitions (`projects.ts`, `todos.ts`, `users.ts`).
    - **`src/lib/trpc.ts`**: Defines the core tRPC instance, context, and authentication middleware.
    - **`src/lib/trpc-client.ts`**: Configures the tRPC client used by the application.
    - **`src/lib/collections.ts`**: The critical abstraction layer where TanStack DB collections are defined. This is where the tRPC client is invoked.
  - **`src/db/`**: Contains the database schema (`schema.ts`) defined with Drizzle ORM and the database connection logic.
  - **`src/components/`**: Shared React components used across the application.
- **`public/`**: Static assets served by the web server.
- **`REPORTS/`**: Contains existing analysis reports, which were not used as input for this analysis.

### Data and Auth Flow

1.  **Authentication**: The application uses **Better Auth** for session management, which operates via standard HTTP cookies.
2.  **Data Sync (Reads)**: The frontend syncs data via Electric SQL. Requests for data shapes are routed through the shape proxy API routes (`/api/todos`, etc.), which validate the user's session cookie and inject row-level security filters before proxying the request to the Electric SQL service.
3.  **Data Mutations (Writes)**: UI interactions trigger methods on the TanStack DB collections (`projectCollection.insert()`, etc.). These methods perform an optimistic local update and then invoke a tRPC mutation via a callback (`onInsert`, `onUpdate`, `onDelete`). The tRPC endpoint performs the actual database write and returns a PostgreSQL transaction ID, which Electric SQL uses to reconcile the optimistic update.
_No output was generated for this step._


## C. tRPC Inventory (the “contract surface”)

The tRPC API surface in this repository is minimal, well-defined, and serves a single purpose: providing a transactional mutation layer for the local-first architecture. It consists of three routers with a total of six active procedures, all of which are mutations.

### Summary Statistics

- **Total Routers**: 3 (projects, todos, users)
- **Total Procedures**: 9 (6 active, 3 stubs)
- **Active Mutations**: 6 (all Create/Update/Delete operations)
- **Lines of Code (tRPC specific)**: ~445 lines across 7 files.

### Detailed Procedure Inventory

The following tables detail every tRPC procedure, its purpose, and its dependencies.

#### Projects Router (`src/lib/trpc/projects.ts`)

This router manages CRUD operations for the `projects` table. Authorization is owner-based.

| Procedure | Input Schema | Output Schema | Auth | Authorization Logic | Client Call Sites |
|---|---|---|---|---|---|
| `create` | `createProjectSchema` | `{ item: Project, txid: number }` | ✓ | `input.owner_id === session.user.id` | `projectCollection.onInsert` |
| `update` | `{ id, data: updateProjectSchema }` | `{ item: Project, txid: number }` | ✓ | `owner_id === session.user.id` | `projectCollection.onUpdate` |
| `delete` | `{ id: number }` | `{ item: Project, txid: number }` | ✓ | `owner_id === session.user.id` | `projectCollection.onDelete` |

#### Todos Router (`src/lib/trpc/todos.ts`)

This router manages CRUD operations for the `todos` table. Authorization is based on membership in the `user_ids` array.

| Procedure | Input Schema | Output Schema | Auth | Authorization Logic | Client Call Sites |
|---|---|---|---|---|---|
| `create` | `createTodoSchema` | `{ item: Todo, txid: number }` | ✓ | None (relies on project access) | `todoCollection.onInsert` |
| `update` | `{ id, data: updateTodoSchema }` | `{ item: Todo, txid: number }` | ✓ | `session.user.id = ANY(user_ids)` | `todoCollection.onUpdate` |
| `delete` | `{ id: number }` | `{ item: Todo, txid: number }` | ✓ | `session.user.id = ANY(user_ids)` | `todoCollection.onDelete` |

#### Users Router (`src/lib/trpc/users.ts`)

This is a stub router that explicitly forbids any user management operations via the API, as this is handled by the Better Auth system.

| Procedure | Input Schema | Output Schema | Auth | Authorization Logic | Client Call Sites |
|---|---|---|---|---|---|
| `create` | `z.any()` | (Throws Error) | ✓ | Always throws `FORBIDDEN` | None |
| `update` | `{ id, data: z.any() }` | (Throws Error) | ✓ | Always throws `FORBIDDEN` | None |
| `delete` | `{ id: string }` | (Throws Error) | ✓ | Always throws `FORBIDDEN` | None |

### tRPC Configuration and Features

The implementation uses a minimal set of tRPC features, which simplifies the migration path.

- **Context**: A context object containing the database connection (`db`) and the user session (`session`) is created for each request (`src/routes/api/trpc/$.ts`).
- **Middleware**: A single `isAuthed` middleware (`src/lib/trpc.ts`) protects all active procedures, ensuring a user is logged in.
- **Client**: A simple proxy client is configured with an `httpBatchLink` to send requests to `/api/trpc`. It passes the session cookie in the headers for authentication (`src/lib/trpc-client.ts`).
- **Error Handling**: Standard `TRPCError` is used for authorization and not-found errors.
- **Transformers**: No data transformers like `superjson` are used. The application relies on standard JSON serialization.
- **Subscriptions**: The application does not use tRPC subscriptions or WebSockets, as real-time updates are handled by Electric SQL.
_No output was generated for this step._
# tRPC API Surface Inventory

## Summary Statistics

- **Total Routers**: 3 (projects, todos, users)
- **Total Procedures**: 9 (6 active, 3 stub)
- **Active Mutations**: 6 (all CUD operations)
- **Lines of Code**: 445 total
  - Core tRPC setup: 52 lines (`src/lib/trpc.ts`)
  - Client setup: 15 lines (`src/lib/trpc-client.ts`)
  - Router definitions: 206 lines (projects: 95, todos: 81, users: 30)
  - API route handler: 37 lines (`src/routes/api/trpc/$.ts`)
  - Collection integration: 135 lines (`src/lib/collections.ts`)

## Detailed Procedure Inventory

### Projects Router (`src/lib/trpc/projects.ts`)

| Procedure | Type | Input Schema | Output Schema | Auth | Authorization Logic | DB Operations | Dependencies |
|-----------|------|--------------|---------------|------|---------------------|---------------|--------------|
| `create` | mutation | `createProjectSchema` (name, description, owner_id, shared_user_ids) | `{ item: Project, txid: number }` | ✓ | Validates `input.owner_id === ctx.session.user.id` | `INSERT INTO projects` | db, generateTxId |
| `update` | mutation | `{ id: number, data: updateProjectSchema }` | `{ item: Project, txid: number }` | ✓ | `WHERE id = ? AND owner_id = session.user.id` | `UPDATE projects` | db, generateTxId |
| `delete` | mutation | `{ id: number }` | `{ item: Project, txid: number }` | ✓ | `WHERE id = ? AND owner_id = session.user.id` | `DELETE FROM projects` | db, generateTxId |

**Input Schemas (Zod via drizzle-zod):**
- `createProjectSchema`: Omits `created_at` (auto-generated)
- `updateProjectSchema`: All fields optional except constraints

**Error Codes:**
- `FORBIDDEN`: When creating project with wrong owner_id
- `NOT_FOUND`: When updating/deleting non-existent or unauthorized project

### Todos Router (`src/lib/trpc/todos.ts`)

| Procedure | Type | Input Schema | Output Schema | Auth | Authorization Logic | DB Operations | Dependencies |
|-----------|------|--------------|---------------|------|---------------------|---------------|--------------|
| `create` | mutation | `createTodoSchema` (user_id, text, completed, project_id, user_ids) | `{ item: Todo, txid: number }` | ✓ | None (relies on project access) | `INSERT INTO todos` | db, generateTxId |
| `update` | mutation | `{ id: number, data: updateTodoSchema }` | `{ item: Todo, txid: number }` | ✓ | `WHERE id = ? AND session.user.id = ANY(user_ids)` | `UPDATE todos` | db, generateTxId |
| `delete` | mutation | `{ id: number }` | `{ item: Todo, txid: number }` | ✓ | `WHERE id = ? AND session.user.id = ANY(user_ids)` | `DELETE FROM todos` | db, generateTxId |

**Input Schemas:**
- `createTodoSchema`: Omits `created_at`
- `updateTodoSchema`: Partial update (text, completed)

**Error Codes:**
- `NOT_FOUND`: When updating/deleting non-existent or unauthorized todo

**Authorization Model:**
- Todos use `user_ids` array (multi-user access)
- Projects use `owner_id` + `shared_user_ids` (owner + shared)

### Users Router (`src/lib/trpc/users.ts`)

| Procedure | Type | Input Schema | Output Schema | Auth | Authorization Logic | DB Operations | Dependencies |
|-----------|------|--------------|---------------|------|---------------------|---------------|--------------|
| `create` | mutation | `z.any()` | Never returns | ✓ | Always throws | None | None |
| `update` | mutation | `{ id: string, data: z.any() }` | Never returns | ✓ | Always throws | None | None |
| `delete` | mutation | `{ id: string }` | Never returns | ✓ | Always throws | None | None |

**Purpose:** Stub router to prevent user management via API (users managed by Better Auth)

**Error Code:** `FORBIDDEN` for all operations

## Client Consumption Patterns

### Direct tRPC Usage: **ZERO**

**Key Finding:** No React components directly import or use the tRPC client!

### Indirect Usage: TanStack DB Collection Callbacks

All tRPC mutations are invoked through TanStack DB collection lifecycle callbacks in `src/lib/collections.ts`:

#### Projects Collection

```typescript
export const projectCollection = createCollection(
  electricCollectionOptions({
    id: `projects`,
    shapeOptions: { url: `/api/projects`, ... },
    schema: selectProjectSchema,
    getKey: (item) => item.id,
    
    onInsert: async ({ transaction }) => {
      const { modified: newProject } = transaction.mutations[0]
      const result = await trpc.projects.create.mutate({
        name: newProject.name,
        description: newProject.description,
        owner_id: newProject.owner_id,
        shared_user_ids: newProject.shared_user_ids,
      })
      return { txid: result.txid }
    },
    
    onUpdate: async ({ transaction }) => {
      const { modified: updatedProject } = transaction.mutations[0]
      const result = await trpc.projects.update.mutate({
        id: updatedProject.id,
        data: {
          name: updatedProject.name,
          description: updatedProject.description,
          shared_user_ids: updatedProject.shared_user_ids,
        },
      })
      return { txid: result.txid }
    },
    
    onDelete: async ({ transaction }) => {
      const { original: deletedProject } = transaction.mutations[0]
      const result = await trpc.projects.delete.mutate({
        id: deletedProject.id,
      })
      return { txid: result.txid }
    },
  })
)
```

#### Todos Collection

Similar pattern with 3 callbacks (onInsert, onUpdate, onDelete)

### UI Component Usage Patterns

Components interact with **collections**, not tRPC:

| Component | Collection Methods Used | Operations |
|-----------|------------------------|------------|
| `_authenticated.tsx` | `projectCollection.insert()` | Create default project, create new project |
| `_authenticated/index.tsx` | `projectCollection.preload()`, `todoCollection.preload()` | Loader preloading |
| `_authenticated/project/$projectId.tsx` | `todoCollection.insert()`, `todoCollection.update()`, `todoCollection.delete()`, `projectCollection.update()` | Full CRUD on todos and projects |
| `_authenticated/project/newItem.tsx` | `projectCollection.preload()`, `todoCollection.preload()` | Loader preloading |

**Total Collection Call Sites:**
- `insert()`: 3 call sites (2 projects, 1 todos)
- `update()`: 5 call sites (4 projects, 1 todos)
- `delete()`: 1 call site (todos)
- `preload()`: 6 call sites (loaders)

### Data Flow Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        UI Component                              │
│  (React component using useLiveQuery)                           │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     │ collection.insert/update/delete()
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                  TanStack DB Collection                          │
│  (Local-first state management)                                 │
│  - Applies optimistic update immediately                        │
│  - Triggers lifecycle callback                                  │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     │ onInsert/onUpdate/onDelete callback
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                    tRPC Client                                   │
│  (src/lib/trpc-client.ts)                                       │
│  - HTTP batch link to /api/trpc                                 │
│  - Sends mutation with cookie auth                              │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     │ HTTP POST /api/trpc/projects.create
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                    tRPC Server                                   │
│  (src/routes/api/trpc/$.ts)                                     │
│  - Creates context: { session, db }                             │
│  - Routes to appropriate router                                 │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     │ router.projects.create()
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                  Projects Router                                 │
│  (src/lib/trpc/projects.ts)                                     │
│  - Validates auth (isAuthed middleware)                         │
│  - Validates ownership                                          │
│  - Starts DB transaction                                        │
│  - Calls generateTxId()                                         │
│  - Executes INSERT/UPDATE/DELETE                                │
│  - Returns { item, txid }                                       │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     │ txid returned to collection
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                  TanStack DB Collection                          │
│  - Receives txid from callback                                  │
│  - Waits for Electric sync to reach txid                        │
│  - Reconciles optimistic update with server state               │
└─────────────────────────────────────────────────────────────────┘
                     ▲
                     │
                     │ Electric sync (separate flow)
                     │
┌─────────────────────────────────────────────────────────────────┐
│                  Electric Shape Stream                           │
│  - Client subscribes via /api/projects (shape proxy)            │
│  - Proxy validates session, adds WHERE clause                   │
│  - Forwards to Electric server                                  │
│  - Electric streams changes from Postgres logical replication   │
│  - Collection updates local state when txid matches             │
└─────────────────────────────────────────────────────────────────┘
```

## tRPC Configuration Details

### Context Creation

**File:** `src/routes/api/trpc/$.ts`

```typescript
createContext: async () => ({
  db,
  session: await auth.api.getSession({ headers: request.headers }),
})
```

**Context Type:** `{ session: Session | null, db: DrizzleDB }`

### Middleware

**File:** `src/lib/trpc.ts`

```typescript
export const isAuthed = middleware(async ({ ctx, next }) => {
  if (!ctx.session?.user) {
    throw new TRPCError({ code: `UNAUTHORIZED` })
  }
  return next({
    ctx: {
      ...ctx,
      session: ctx.session,
    },
  })
})
```

**Usage:** All active procedures use `authedProcedure = procedure.use(isAuthed)`

### Client Configuration

**File:** `src/lib/trpc-client.ts`

```typescript
export const trpc = createTRPCProxyClient<AppRouter>({
  links: [
    httpBatchLink({
      url: `/api/trpc`,
      async headers() {
        return {
          cookie: typeof document !== `undefined` ? document.cookie : ``,
        }
      },
    }),
  ],
})
```

**Features:**
- HTTP batching enabled (multiple mutations in single request)
- Cookie-based auth (Better Auth session)
- Type inference via `AppRouter` type import
- No React Query integration (direct client usage)

### Special Utilities

#### Transaction ID Generator

**File:** `src/lib/trpc.ts`

```typescript
export async function generateTxId(
  tx: TransactionContext
): Promise<number> {
  const result = await tx.execute(
    sql`SELECT pg_current_xact_id()::xid::text as txid`
  )
  const txid = result.rows[0]?.txid
  if (txid === undefined) {
    throw new Error(`Failed to get transaction ID`)
  }
  return parseInt(txid as string, 10)
}
```

**Purpose:** Returns PostgreSQL transaction ID for Electric sync coordination

**Usage:** Called in every mutation to enable optimistic UI updates

## tRPC Features NOT Used

- ❌ React Query hooks (`trpc.useQuery`, `trpc.useMutation`)
- ❌ Subscriptions / WebSockets
- ❌ Server-side rendering (SSR) with tRPC
- ❌ Transformers (superjson, etc.)
- ❌ Custom links (only httpBatchLink)
- ❌ Query procedures (only mutations)
- ❌ Nested routers (flat 3-router structure)
- ❌ Input/output transformers
- ❌ Error formatters (uses default TRPCError)

## tRPC Features Used

- ✅ Type inference (AppRouter type)
- ✅ Zod input validation
- ✅ Middleware (isAuthed)
- ✅ Context (session, db)
- ✅ HTTP batching
- ✅ Mutations (all procedures are mutations)
- ✅ Error handling (TRPCError codes)
- ✅ Cookie-based auth

## Coupling Analysis

### Strong Coupling (Hard to Replace)

1. **Collection Callbacks** (`src/lib/collections.ts`)
   - 6 callbacks directly call `trpc.*.*.mutate()`
   - Expect `{ txid: number }` return value
   - **Impact:** Must rewrite all callbacks

2. **Type Inference** (`src/lib/trpc-client.ts`)
   - Client uses `AppRouter` type import
   - **Impact:** Must regenerate types or use different type system

### Weak Coupling (Easy to Replace)

1. **Router Definitions** (`src/lib/trpc/*.ts`)
   - Standard CRUD logic, no tRPC-specific patterns
   - Could be rewritten as plain functions
   - **Impact:** Straightforward translation to other frameworks

2. **API Route Handler** (`src/routes/api/trpc/$.ts`)
   - Single file, clear responsibility
   - **Impact:** Replace with new framework's route handler

3. **Context/Middleware** (`src/lib/trpc.ts`)
   - Auth middleware is simple session check
   - Context creation is just object construction
   - **Impact:** Easy to replicate in other frameworks

### Zero Coupling (Unaffected)

1. **UI Components** (all `src/routes/**/*.tsx`)
   - No direct tRPC imports
   - Only interact with collections
   - **Impact:** No changes needed

2. **Database Schema** (`src/db/schema.ts`)
   - Drizzle schema, independent of tRPC
   - **Impact:** No changes needed

3. **Electric Sync** (`src/routes/api/*.ts` shape proxies)
   - Separate from tRPC mutation flow
   - **Impact:** No changes needed

4. **Auth System** (`src/lib/auth.ts`)
   - Better Auth, independent of tRPC
   - **Impact:** No changes needed

## Replacement Surface Area

**Files to Modify:**
1. `src/lib/trpc-client.ts` - Replace client
2. `src/lib/trpc.ts` - Replace context/middleware
3. `src/lib/trpc/projects.ts` - Rewrite router
4. `src/lib/trpc/todos.ts` - Rewrite router
5. `src/lib/trpc/users.ts` - Rewrite router (or remove)
6. `src/routes/api/trpc/$.ts` - Replace route handler
7. `src/lib/collections.ts` - Update callback imports

**Files to Delete:**
- All of the above (after replacement)

**Files Unchanged:**
- All UI components (28+ files)
- All shape proxy routes (3 files)
- Database schema (1 file)
- Auth configuration (2 files)
- Build configuration (4 files)

**Estimated Effort:**
- **Core replacement:** 7 files, ~445 lines
- **Testing required:** 6 mutation operations, 3 collections
- **No UI changes needed**

## Transaction ID Dependency

**Critical Pattern:** All mutations return `{ item: T, txid: number }`

**Why it matters:**
- TanStack DB collections use txid to coordinate optimistic updates
- Electric sync engine uses PostgreSQL logical replication
- txid allows collection to know when server state matches optimistic state

**Implementation:**
```typescript
// In every mutation
const result = await ctx.db.transaction(async (tx) => {
  const txid = await generateTxId(tx)
  const [newItem] = await tx.insert(...).returning()
  return { item: newItem, txid }
})
```

**Requirement for any replacement:**
- Must support PostgreSQL transactions
- Must be able to query `pg_current_xact_id()`
- Must return txid in mutation response
- **This is NOT tRPC-specific, it's PostgreSQL + Electric pattern**


## D. Client Consumption Patterns

A critical finding of this analysis is that the tRPC client is **not directly consumed by any UI components**. Instead, it is abstracted away behind the TanStack DB Collection API, which serves as the sole interaction point for the frontend when performing mutations. This significantly decouples the frontend from the specific implementation of the mutation layer.

### The Collection Callback Abstraction

All tRPC mutations are invoked exclusively within the lifecycle callbacks of the `projectCollection` and `todoCollection` defined in `src/lib/collections.ts`. This file is the only place in the entire codebase where the `trpc` client is imported and used.

```typescript
// File: src/lib/collections.ts

import { trpc } from "@/lib/trpc-client";

export const projectCollection = createCollection(
  electricCollectionOptions({
    // ... other options
    onInsert: async ({ transaction }) => {
      const { modified: newProject } = transaction.mutations[0];
      const result = await trpc.projects.create.mutate({ ... });
      return { txid: result.txid };
    },
    onUpdate: async ({ transaction }) => {
      const { modified: updatedProject } = transaction.mutations[0];
      const result = await trpc.projects.update.mutate({ ... });
      return { txid: result.txid };
    },
    onDelete: async ({ transaction }) => {
      const { original: deletedProject } = transaction.mutations[0];
      const result = await trpc.projects.delete.mutate({ ... });
      return { txid: result.txid };
    },
  })
);
```

This pattern is consistent for both the `projects` and `todos` collections. The UI components, such as the one at `src/routes/_authenticated/project/$projectId.tsx`, call methods like `projectCollection.update()` or `todoCollection.insert()`, but they have no knowledge that a tRPC call is being made under the hood.

### Data Flow for Mutations

The end-to-end flow for a mutation is as follows:

1.  **UI Interaction**: A user action in a React component triggers a collection method (e.g., `todoCollection.insert({...})`).
2.  **Optimistic Update**: TanStack DB immediately applies this change to its local, in-memory database, and the UI updates instantly.
3.  **Callback Invocation**: The collection's corresponding lifecycle callback (`onInsert`, `onUpdate`, or `onDelete`) is executed.
4.  **tRPC Mutation**: Inside the callback, the `trpc` client is used to call the appropriate mutation endpoint (e.g., `trpc.todos.create.mutate({...})`).
5.  **Server-Side Execution**: The tRPC server validates the request, performs the database operation within a transaction, and retrieves the PostgreSQL transaction ID (`txid`).
6.  **Transaction ID Return**: The `txid` is returned to the collection callback.
7.  **Sync Reconciliation**: The collection uses this `txid` to coordinate with the Electric SQL sync engine, ensuring that the local optimistic update is correctly reconciled with the authoritative state from the server once the corresponding transaction is received through the replication stream.

### SSR and Authentication Considerations

-   **Server-Side Rendering (SSR)**: The application uses TanStack Start for SSR. However, the tRPC client is only used on the client-side within the collection callbacks. The initial data load for SSR is handled by preloading the collections, which uses the Electric SQL shape proxy routes, not tRPC.
-   **Authentication Token Transport**: The tRPC client is configured to automatically include the `document.cookie` in the headers of each request. This seamlessly transports the Better Auth session cookie to the backend, where the `isAuthed` middleware can validate the user's session.
_No output was generated for this step._


## E. Encore.ts Fit Assessment

Encore.ts is an excellent fit for replacing the tRPC mutation layer in the `operator` repository. The analysis confirms that all existing architectural patterns can be cleanly mapped to Encore.ts equivalents without compromising the application's local-first design. The migration is not only possible but also architecturally sound.

### Pattern Mapping: tRPC to Encore.ts

The core patterns used in the current tRPC implementation have direct and often simpler equivalents in Encore.ts. This ensures that the migration can be a near one-to-one replacement of logic, minimizing the risk of introducing architectural drift.

| tRPC Pattern | Encore.ts Equivalent | Complexity | Notes |
|---|---|---|---|
| **Procedure** | `api()` endpoint | Low | Declarative syntax for defining API endpoints. |
| **Input Validation (Zod)** | TypeScript Interfaces | Low | Encore provides runtime validation based on standard TS interfaces. |
| **Auth Context** | `auth: true` & `getAuthData()` | Low | Built-in auth handling, simpler than manual context creation. |
| **Middleware** | Encore Middleware | Low | Similar concept for cross-cutting concerns. |
| **Router** | Encore Service | Low | A service acts as a container for related endpoints, similar to a router. |
| **Client** | Generated Client (`~encore/clients`) | Low | Encore automatically generates a type-safe client. |
| **Transaction ID** | Custom SQL Query | Low | The `pg_current_xact_id()` function is standard PostgreSQL and works identically in Encore. |

### Client Consumption and Caching

One of the most significant findings is that the frontend's interaction with the backend is already abstracted. UI components do not call tRPC directly; they interact with TanStack DB collections. This means the client-side code that consumes the backend API is limited to the collection callbacks in `src/lib/collections.ts`.

**Before (tRPC):**
```typescript
// src/lib/collections.ts
import { trpc } from "@/lib/trpc-client";

// ...
onInsert: async ({ transaction }) => {
  const result = await trpc.todos.create.mutate({ ... });
  return { txid: result.txid };
}
```

**After (Encore.ts):**
```typescript
// src/lib/collections.ts
import { todos } from "~encore/clients"; // Encore's generated client

// ...
onInsert: async ({ transaction }) => {
  const result = await todos.createTodo({ ... }); // Call the Encore endpoint
  return { txid: result.txid };
}
```

This level of abstraction means that **no UI components need to be changed**. The migration is entirely a backend and data-layer concern. Furthermore, because caching and optimistic updates are handled by TanStack DB and Electric SQL, this critical functionality is unaffected by the migration. The new Encore endpoints simply need to continue providing the `txid` in their response, which has been verified as feasible.

### Shape Proxy Route Compatibility

The existing shape proxy routes, which are essential for Electric SQL's real-time sync, are simple HTTP handlers. Encore.ts can replicate this pattern using its `api.raw` endpoint definition, which allows for direct control over the request and response, including the ability to stream data from the Electric SQL service. This confirms that the entire backend, including both the mutation layer and the sync layer's supporting routes, can be consolidated into Encore.ts.


## F. Decision Matrix

Four potential migration options were analyzed to determine the optimal path forward. The options were evaluated against criteria including engineering effort, risk, time-to-value, and long-term maintainability. The analysis strongly favors an incremental replacement strategy.

### Options Analysis

1.  **Option A: Keep tRPC and Integrate Encore Behind It (BFF Pattern)**: This option involves keeping tRPC as a facade and building Encore services behind it. While low-risk, it adds a permanent layer of complexity and fails to achieve the goal of replacing tRPC. It is not recommended.

2.  **Option B: Replace tRPC Incrementally (Recommended)**: This strategy involves replacing one tRPC router at a time with an Encore service. It provides the best balance of risk and effort, allowing for a safe, phased migration with testable, shippable slices. This is the recommended approach.

3.  **Option C: Full Replacement (Big Bang)**: This option involves rewriting the entire mutation layer at once. It is the highest-risk approach, offering no incremental value and making rollbacks extremely difficult. It is not recommended for a production system.

4.  **Option D: Hybrid Long-Term**: This option involves permanently maintaining both tRPC and Encore for different domains. This leads to long-term architectural complexity and maintenance overhead. It is not recommended as the application's domains are homogenous.

### Comparison Matrix

The following matrix provides a detailed comparison of the four options.

| Criterion | Option A (BFF) | Option B (Incremental) | Option C (Big Bang) | Option D (Hybrid) |
|---|---|---|---|---|
| **Engineering Effort** | Medium | **Medium-Large** | Medium | Small → Large |
| **Risk Level** | Low | **Medium** | High | Medium |
| **Time to First Value** | 1-2 weeks | **1 week** | 3-4 weeks | 1 week |
| **Long-term Maintainability** | Poor | **Excellent** | Excellent | Poor |
| **Type Safety (End-to-End)** | Good | **Excellent** | Excellent | Mixed |
| **Observability** | Complex | **Good** | Good | Complex |
| **Achieves Goal** | ❌ No | **✅ Yes** | ✅ Yes | ❌ No |
| **Rollback Capability** | Easy | **Easy (per slice)** | Hard | N/A |

### Conclusion and Recommendation

**Option B: Incremental Replacement** is the unequivocally recommended path. It is the only option that systematically achieves the migration goal while managing risk effectively. The application's architecture, with its clean separation between the UI and the mutation layer, is perfectly suited for this type of phased migration. The ability to test and deploy each migrated router as an independent slice provides a high degree of confidence and control throughout the process.


## G. Migration Plan

Based on the recommendation of **Option B: Incremental Replacement**, this section outlines a detailed, five-slice migration plan. This plan is designed to be executed over 4-6 weeks by a small team, minimizing risk and delivering value at each stage.


### Migration Slices

The migration is broken down into five distinct, sequential slices. Each slice is a self-contained unit of work that can be developed, tested, and deployed independently.

#### Slice 1: Setup Encore + Migrate Users Router (Proof of Concept)

- **Duration**: 1 week
- **Goal**: Establish the Encore infrastructure and migrate the simplest router (the `users` stub). This slice serves as a proof-of-concept to validate the core architectural assumptions, including the integration with Better Auth.
- **Success Criteria**: The Encore backend is running alongside the existing application, the Encore auth handler correctly validates session cookies, and there are no regressions in user-related functionality.

#### Slice 2: Migrate Todos Router

- **Duration**: 1-2 weeks
- **Goal**: Migrate the first full CRUD router (`todos`). This is the most critical slice, as it will be the first to implement the transaction ID generation pattern within Encore and test the end-to-end optimistic update flow.
- **Success Criteria**: All CRUD operations for todos work correctly through Encore, optimistic UI updates are seamless, and the transaction ID coordination with Electric SQL is verified.

#### Slice 3: Migrate Projects Router

- **Duration**: 1-2 weeks
- **Goal**: Migrate the `projects` CRUD router. This slice is similar in complexity to the todos router but involves a different authorization model (owner-based vs. shared users), providing a good test of Encore's flexibility.
- **Success Criteria**: All CRUD operations for projects work correctly through Encore, the owner-based authorization logic is correctly enforced, and there are no regressions in project-related functionality.

#### Slice 4: Migrate Shape Proxy Routes (Optional)

- **Duration**: 1 week
- **Goal**: Move the Electric SQL shape proxy routes from TanStack Start to Encore. This is an optional but recommended step to consolidate all backend logic into a single framework.
- **Success Criteria**: The frontend successfully loads data via the new Encore-based shape proxies, and the old TanStack Start routes are safely removed.

#### Slice 5: Remove tRPC Dependencies

- **Duration**: 1 week
- **Goal**: The final cleanup slice. This involves removing all tRPC-related code, dependencies, and feature flags from the codebase, leaving a clean, Encore-only backend.
- **Success Criteria**: The application is completely free of tRPC dependencies, all tests pass, and the codebase is simpler and easier to maintain.

### Deployment and Rollback

Each slice will be deployed using a feature-flag-driven approach. The new Encore-based code will be deployed to production with the feature flag turned off. The flag can then be gradually enabled for a percentage of users, allowing for careful monitoring of performance and error rates. If any issues arise, the feature flag can be instantly turned off, providing a zero-downtime rollback to the existing tRPC implementation.


## H. Risk Register

A comprehensive risk register has been developed to identify, assess, and mitigate potential issues during the migration. The risks are categorized as technical, security, data integrity, and process-related. The incremental migration plan is the primary mitigation for many of these risks, as it allows for early detection and correction of issues.


### Key Risks and Mitigations

The most significant risks are not technical but procedural. The top three risks identified are:

1.  **Breaking API Contracts During Migration (High Risk)**: Changes to request or response formats could break the frontend. This is mitigated by the incremental approach, extensive testing, and the use of feature flags for instant rollback.

2.  **Auth Token Transport Changes (High Risk)**: The integration with the custom Better Auth system is a critical point of failure. This is mitigated by isolating and thoroughly testing the new Encore auth handler in the first slice of the migration, before any core business logic is migrated.

3.  **Transaction ID Coordination Failures (Medium Risk)**: The coordination between the mutation's transaction ID and the Electric SQL sync engine is critical for the UI's optimistic updates. While the underlying PostgreSQL function is standard, any failure here would lead to a degraded user experience. This is mitigated by extensive end-to-end testing in the second slice of the migration.

All other identified risks, such as those related to developer experience, deployment complexity, and caching, are rated as Medium or Low and are considered highly manageable with standard engineering practices.

### Risk Mitigation Summary

A summary of the top risks and their primary mitigations is provided below.

| Risk | Level | Primary Mitigation | Backup Mitigation |
|---|---|---|---|
| Breaking API Contracts | High | Integration tests, feature flags | Rollback via feature flag |
| Auth Token Transport | High | Thorough testing in Slice 1 | Keep auth in TanStack Start |
| Transaction ID Coordination | Medium | Test extensively, monitor logs | Rollback to tRPC |
| Dev Experience Regressions | Medium | Training, documentation | Revert if DX is significantly worse |
| Deployment Pipeline Changes | Medium | Staging tests, automation | Blue-green deployment |
| Concurrent Development | Medium | Code freeze, communication | Extend migration plan |


## I. Conclusion

The migration from tRPC to Encore.ts for the `operator` repository is a low-risk, high-reward initiative. The existing architecture's clean separation of concerns and minimal use of advanced tRPC features make it an ideal candidate for a swift and efficient replacement. The recommended incremental migration plan provides a clear, actionable path to achieving a more scalable, maintainable, and feature-rich backend architecture without disrupting the application's sophisticated local-first user experience.

The adoption of Encore.ts will not only simplify the current stack by consolidating backend logic into a single framework but also unlock powerful new capabilities, such as event-driven architectures with Pub/Sub and scheduled tasks with Cron Jobs. This move positions the `operator` application for future growth and complexity while paying down a small but significant piece of technical debt.
