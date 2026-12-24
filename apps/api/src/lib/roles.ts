import type { AuthUser } from '../ports.ts'

/** Admins are the emails in ADMIN_EMAILS. */
export function isAdmin(user: AuthUser, adminEmails: string[]): boolean {
  return Boolean(user.email) && adminEmails.some((e) => e.toLowerCase() === user.email!.toLowerCase())
}
