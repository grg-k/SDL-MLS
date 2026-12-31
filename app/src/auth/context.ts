import { createContext, useContext } from 'react'
import type { Session } from './model'

export interface AuthActions {
  signInWithGoogle: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  resetPassword: (email: string) => Promise<void>
  resendVerification: () => Promise<void>
  /** Re-checks verification and invitations without signing out. */
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

export type AuthValue = AuthActions & { session: Session }

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside an auth provider')
  return value
}
