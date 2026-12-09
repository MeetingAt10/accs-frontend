import { toast } from '@meetingat10/design-system/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter, useRouterState } from '@tanstack/react-router'

import { ApiError, performPageAction, type PageAction } from '@/lib/api'
import { replaceFilters } from '@/lib/url-filters'

// Shared bits for the proposal's portal screens (Capstone Archive, Lab Equipment; 9 December 2026).

export type Item = Record<string, unknown>
export const object = (value: unknown): Item => value && typeof value === 'object' && !Array.isArray(value) ? value as Item : {}
export const items = (value: unknown): Item[] => Array.isArray(value) ? value.map(object) : []
export const text = (value: unknown, fallback = '') => typeof value === 'string' || typeof value === 'number' ? String(value) : fallback
export const texts = (value: unknown): string[] => Array.isArray(value) ? value.map((entry) => text(entry)).filter(Boolean) : []

/** A page action that refreshes every page and toasts the server's message. */
export function useServiceAction(pageId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (action: PageAction) => performPageAction(pageId, action),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['page'] })
      toast(result.message, { tone: 'success' })
    },
  })
}

/** The message for one field from a validation error, if any. */
export const fieldError = (error: unknown, path: string) => error instanceof ApiError ? error.fields?.find((field) => field.path === path || field.path.startsWith(path + '.'))?.message : undefined
/** The error to show above a form: the server's message, unless it only names fields shown beside them. */
export const formError = (error: unknown) => !error ? undefined : error instanceof ApiError ? (error.fields?.length ? undefined : error.message) : "Can't reach ACCS right now. Check your connection and try again."

/** The current URL filters, and a setter that replaces one filter (empty removes it). */
export function useFilters() {
  const router = useRouter()
  const location = useRouterState({ select: (state) => state.location })
  const params = new URLSearchParams(location.searchStr)
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(location.searchStr)
    if (value) next.set(name, value)
    else next.delete(name)
    replaceFilters(router, location.pathname, next)
  }
  return { get: (name: string) => params.get(name) ?? '', set, raw: location.searchStr.replace(/^\?/, '') }
}

export const fileSize = (bytes: unknown) => {
  const size = Number(bytes) || 0
  return size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`
}
