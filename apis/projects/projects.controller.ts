import { api, APIError } from "encore.dev/api"
import { and, eq, sql } from "drizzle-orm"
import * as p from "drizzle-orm/pg-core"
import { db } from "@/db/connection"

// Local Drizzle schema for the projects table, matching src/db/schema.ts
const projectsTable = p.pgTable(`projects`, {
  id: p
    .integer()
    .primaryKey()
    .generatedAlwaysAsIdentity(),
  name: p.varchar({ length: 255 }).notNull(),
  description: p.text(),
  shared_user_ids: p.text(`shared_user_ids`).array().notNull().default([]),
  created_at: p
    .timestamp({ withTimezone: true })
    .notNull()
    .defaultNow(),
  owner_id: p.text(`owner_id`).notNull(),
})

// Simple DTOs for Encore's metadata parser
export interface CreateProjectInput {
  name: string
  description: string | null
  shared_user_ids: string[]
  owner_id: string
}

export interface UpdateProjectData {
  name?: string
  description?: string | null
  shared_user_ids?: string[]
}

export interface ProjectMutationResult {
  item: any
  txid: number
}

async function generateTxId(
  tx: Pick<typeof db, "execute">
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

function requireUserId(meta: any): string {
  const userId: string | undefined = meta?.auth?.user?.id

  if (!userId) {
    throw APIError.unauthenticated(`Not authenticated`)
  }

  return userId
}

export const create = api(
  { expose: true, method: "POST", path: "/projects", auth: true },
  async (
    input: CreateProjectInput,
    meta
  ): Promise<{
    item: any
    txid: number
  }> => {
    const parsed = input
    const userId = requireUserId(meta)

    if (parsed.owner_id !== userId) {
      throw APIError.permissionDenied(
        `You can only create projects you own`
      )
    }

    const result = await db.transaction(async (tx) => {
      const txid = await generateTxId(tx)
      const [newItem] = await tx
        .insert(projectsTable)
        .values(parsed)
        .returning()
      return { item: newItem, txid }
    })

    return result
  }
)

export const update = api(
  { expose: true, method: "PATCH", path: "/projects/:id", auth: true },
  async (
    {
      id,
      data,
    }: {
      id: number
      data: UpdateProjectData
    },
    meta
  ): Promise<ProjectMutationResult> => {
    const parsedData = data
    const userId = requireUserId(meta)

    const result = await db.transaction(async (tx) => {
      const txid = await generateTxId(tx)
      const [updatedItem] = await tx
        .update(projectsTable)
        .set(parsedData)
        .where(
          and(
            eq(projectsTable.id, id),
            eq(projectsTable.owner_id, userId)
          )
        )
        .returning()

      if (!updatedItem) {
        throw APIError.notFound(
          `Project not found or you do not have permission to update it`
        )
      }

      return { item: updatedItem, txid }
    })

    return result
  }
)

export const destroy = api(
  { expose: true, method: "DELETE", path: "/projects/:id", auth: true },
  async (
    { id }: { id: number },
    meta
  ): Promise<ProjectMutationResult> => {
    const userId = requireUserId(meta)

    const result = await db.transaction(async (tx) => {
      const txid = await generateTxId(tx)
      const [deletedItem] = await tx
        .delete(projectsTable)
        .where(
          and(
            eq(projectsTable.id, id),
            eq(projectsTable.owner_id, userId)
          )
        )
        .returning()

      if (!deletedItem) {
        throw APIError.notFound(
          `Project not found or you do not have permission to delete it`
        )
      }

      return { item: deletedItem, txid }
    })

    return result
  }
)

