import { api, APIError } from "encore.dev/api"
import { and, arrayContains, eq, sql } from "drizzle-orm"
import * as p from "drizzle-orm/pg-core"
import { db } from "@/db/connection"

// Local Drizzle schema for the todos table, matching src/db/schema.ts
const todosTable = p.pgTable(`todos`, {
  id: p
    .integer()
    .primaryKey()
    .generatedAlwaysAsIdentity(),
  text: p.varchar({ length: 500 }).notNull(),
  completed: p.boolean().notNull().default(false),
  created_at: p
    .timestamp({ withTimezone: true })
    .notNull()
    .defaultNow(),
  user_id: p.text(`user_id`).notNull(),
  project_id: p.integer(`project_id`).notNull(),
  user_ids: p.text(`user_ids`).array().notNull().default([]),
})

// Simple DTOs for Encore's metadata parser
export interface CreateTodoInput {
  user_id: string
  text: string
  completed: boolean
  project_id: number
  user_ids: string[]
}

export interface UpdateTodoData {
  text?: string
  completed?: boolean
}

export interface TodoMutationResult {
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
  { expose: true, method: "POST", path: "/todos", auth: true },
  async (
    input: CreateTodoInput,
    meta
  ): Promise<TodoMutationResult> => {
    const parsed = input
    const userId = requireUserId(meta)

    // Optional extra safety: ensure the creator matches the current user
    if (parsed.user_id !== userId) {
      throw APIError.permissionDenied(
        `You can only create todos for yourself`
      )
    }

    const result = await db.transaction(async (tx) => {
      const txid = await generateTxId(tx)
      const [newItem] = await tx.insert(todosTable).values(parsed).returning()
      return { item: newItem, txid }
    })

    return result
  }
)

export const update = api(
  { expose: true, method: "PATCH", path: "/todos/:id", auth: true },
  async (
    {
      id,
      data,
    }: {
      id: number
      data: UpdateTodoData
    },
    meta
  ): Promise<TodoMutationResult> => {
    const parsedData = data
    const userId = requireUserId(meta)

    const result = await db.transaction(async (tx) => {
      const txid = await generateTxId(tx)
      const [updatedItem] = await tx
        .update(todosTable)
        .set(parsedData)
        .where(
          and(
            eq(todosTable.id, id),
            arrayContains(todosTable.user_ids, [userId])
          )
        )
        .returning()

      if (!updatedItem) {
        throw APIError.notFound(
          `Todo not found or you do not have permission to update it`
        )
      }

      return { item: updatedItem, txid }
    })

    return result
  }
)

export const destroy = api(
  { expose: true, method: "DELETE", path: "/todos/:id", auth: true },
  async (
    { id }: { id: number },
    meta
  ): Promise<TodoMutationResult> => {
    const userId = requireUserId(meta)

    const result = await db.transaction(async (tx) => {
      const txid = await generateTxId(tx)
      const [deletedItem] = await tx
        .delete(todosTable)
        .where(
          and(
            eq(todosTable.id, id),
            arrayContains(todosTable.user_ids, [userId])
          )
        )
        .returning()

      if (!deletedItem) {
        throw APIError.notFound(
          `Todo not found or you do not have permission to delete it`
        )
      }

      return { item: deletedItem, txid }
    })

    return result
  }
)

