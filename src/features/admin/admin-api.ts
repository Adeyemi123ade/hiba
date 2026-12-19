import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

// The admin page reads only through database functions that check the admin role first
// (migration 0026). A non-admin gets an error from the database, whatever the browser does.

export interface Overview {
  users: { total: number; verified: number; active_7d: number; new_7d: number; suspended: number; signups_by_day: { day: string; count: number }[] }
  content: { ideas: number; by_status: Record<string, number> }
  linkedin: { connected: number; expired: number; expiring_7d: number; attempts_30d: number; published_30d: number; failed_30d: number; retried_30d: number }
  health: { publisher_last_run: string | null; overdue_posts: number; errors_24h: number; ai_failures_24h: number; ai_failures_30d?: number; ai_clarifications_24h?: number; publish_failures_24h: number }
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
  /** Every connected social account (migration 0034); empty before it is run. */
  accounts?: ConnectedAccount[]
  total: number
}

/**
 * One connected social account, as the platform returned it (HPD-219). The same shape for every
 * platform, so a new platform shows up without changes here. Never contains tokens.
 */
export interface ConnectedAccount {
  platform: string
  account_id: string | null
  display_name: string | null
  username: string | null
  email: string | null
  picture: string | null
  status: 'connected' | 'expired'
  connected_at: string | null
  expires_at: string | null
  last_verified_at: string | null
  /** Admins only: LinkedIn's last refusal of this connection. */
  last_error?: string | null
  last_error_at?: string | null
}

/** One row of the failure log: an AI request or a publishing attempt that did not go out. */
export interface FailureRecord {
  ref: string
  kind: 'ai' | 'publish'
  created_at: string
  user_id: string
  email: string | null
  user_name: string | null
  operation: string
  via: 'schedule' | 'manual' | null
  platform: string | null
  account_name: string | null
  account_id: string | null
  status: 'failed' | 'clarification' | 'retry' | 'unconfirmed'
  error_code: string | null
  message: string | null
  attempts: number
  later_status: string | null
  later_at: string | null
  model: string | null
  idea_id: string | null
  post_id: string | null
  comment_id: string | null
  total: number
}

export interface FailurePattern {
  kind: 'ai' | 'publish'
  operation: string
  status: string
  error_code: string | null
  reason: string
  occurrences: number
  people: number
  first_at: string
  last_at: string
}

export interface FailureFilters {
  search: string
  platform: string
  operation: string
  status: 'failures' | 'clarification' | 'retry' | 'all'
  /** yyyy-mm-dd, inclusive; empty for no limit. */
  from: string
  to: string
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

/** The failure log (HPD-219). `to` is inclusive: the whole of that day is included. */
export const useFailures = (filters: FailureFilters, page: number, enabled: boolean) =>
  useQuery({
    queryKey: ['admin', 'failures', filters, page],
    enabled,
    placeholderData: (previous) => previous,
    queryFn: () => call<FailureRecord[]>('admin_failures', {
      p_search: filters.search || null,
      p_platform: filters.platform || null,
      p_operation: filters.operation || null,
      p_status: filters.status,
      p_from: filters.from ? new Date(`${filters.from}T00:00:00`).toISOString() : null,
      p_to: filters.to ? new Date(new Date(`${filters.to}T00:00:00`).getTime() + 86_400_000).toISOString() : null,
      p_limit: PAGE_SIZE,
      p_offset: page * PAGE_SIZE,
    }),
  })

export const useFailurePatterns = (enabled: boolean) =>
  useQuery({ queryKey: ['admin', 'failure-patterns'], enabled, queryFn: () => call<FailurePattern[]>('admin_failure_patterns', { p_days: 30 }) })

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
