import { trpc } from "@/lib/trpc-client"

// This module provides a thin abstraction over the current tRPC-based
// mutation layer. It intentionally mirrors the shape of the mutation
// API described in `conversion-report.md` so that it can later be
// replaced by an Encore.ts client with minimal changes.
//
// During the Encore.ts migration, the implementations below can be
// swapped to call the generated Encore client instead of `trpc`.

export const projectsMutations = {
  create: (input: {
    name: string
    description: string | null
    owner_id: string
    shared_user_ids: string[]
  }) => {
    return trpc.projects.create.mutate(input)
  },

  update: (input: {
    id: number
    data: {
      name: string
      description: string | null
      shared_user_ids: string[]
    }
  }) => {
    return trpc.projects.update.mutate(input)
  },

  delete: (input: { id: number }) => {
    return trpc.projects.delete.mutate(input)
  },
}

export const todosMutations = {
  create: (input: {
    user_id: string
    text: string
    completed: boolean
    project_id: number
    user_ids: string[]
  }) => {
    return trpc.todos.create.mutate(input)
  },

  update: (input: {
    id: number
    data: {
      text: string
      completed: boolean
    }
  }) => {
    return trpc.todos.update.mutate(input)
  },

  delete: (input: { id: number }) => {
    return trpc.todos.delete.mutate(input)
  },
}

