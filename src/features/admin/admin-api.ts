import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

// The admin page reads only through database functions that check the admin role first
// (migration 0026). A non-admin gets an error from the database, whatever the browser does.

export interface Overview {
  users: { total: number; verified: number; active_7d: number; new_7d: number; suspended: number; signups_by_day: { day: string; count: number }[] }
  content: { ideas: number; by_status: Record<string, number> }
  linkedin: { connected: number; expired: number; expiring_7d: number; attempts_30d: number; published_30d: number; failed_30d: number; retried_30d: number }
  health: { publisher_last_run: string | null; overdue_posts: number; errors_24h: number; ai_failures_24h: number; publish_failures_24h: number }
}

export interface AdminUser {
  id: string
  email: string
  name: string | null
  created_at: string
  verified: boolean
  last_sign_in_at: string | null
  last_activity_at: string | null
  onboarded: boolean
  plan: string
  linkedin: 'none' | 'connected' | 'expired'
  posts: number
  published: number
  suspended: boolean
  is_admin: boolean
  total: number
}

export interface AppError { id: number; created_at: string; source: string; area: string; message: string; path: string | null }
export interface AuditEvent { id: number; created_at: string; event: string; actor_email: string | null; subject_email: string | null; detail: Record<string, unknown> }

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

/** Whether the signed-in person is an admin. False when unknown (offline, or before migration 0026). */
export function useIsAdmin(userId: string | undefined) {
  return useQuery({
    queryKey: ['is-admin', userId],
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('is_admin')
      return !error && data === true
    },
  })
}

export const useOverview = () =>
  useQuery({ queryKey: ['admin', 'overview'], queryFn: () => call<Overview>('admin_overview'), refetchInterval: 60_000 })

export const PAGE_SIZE = 25
export const useUsers = (search: string, page: number) =>
  useQuery({
    queryKey: ['admin', 'users', search, page],
    queryFn: () => call<AdminUser[]>('admin_list_users', { p_search: search || null, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE }),
    placeholderData: (previous) => previous,
  })

export const useErrors = () => useQuery({ queryKey: ['admin', 'errors'], queryFn: () => call<AppError[]>('admin_recent_errors', { p_limit: 50 }) })
export const useAuditLog = () => useQuery({ queryKey: ['admin', 'audit'], queryFn: () => call<AuditEvent[]>('admin_audit_log', { p_limit: 50 }) })

/** Suspend or reactivate: the admin function changes the database and sign-in together. */
export function useSetSuspended() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, suspend, reason }: { userId: string; suspend: boolean; reason?: string }) => {
      const { error } = await supabase.functions.invoke('admin', { body: { action: suspend ? 'suspend' : 'reactivate', userId, reason } })
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  })
}
