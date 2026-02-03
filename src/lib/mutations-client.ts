import { getEncoreClient } from "@/lib/encore-client"

// This module provides a thin abstraction over the mutation layer.
// It mirrors the shape of the mutation API described in
// `conversion-report.md`, and is now implemented via the Encore.ts
// generated client.

const encore = getEncoreClient()

export const projectsMutations = {
  create: (input: {
    name: string
    description: string | null
    owner_id: string
    shared_user_ids: string[]
  }) => {
    return encore.projects.create(input)
  },

  update: (input: {
    id: number
    data: {
      name: string
      description: string | null
      shared_user_ids: string[]
    }
  }) => {
    return encore.projects.update(input.id, { data: input.data })
  },

  delete: (input: { id: number }) => {
    return encore.projects.destroy(input.id)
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
    return encore.todos.create(input)
  },

  update: (input: {
    id: number
    data: {
      text: string
      completed: boolean
    }
  }) => {
    return encore.todos.update(input.id, { data: input.data })
  },

  delete: (input: { id: number }) => {
    return encore.todos.destroy(input.id)
  },
}

