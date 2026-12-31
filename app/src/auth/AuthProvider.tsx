import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { claimInvitation, ensureProfile } from '../data/accounts'
import { auth, db, forgetDevice } from '../firebase/app'
import { offlineEnabled } from '../firebase/offline'
import { useI18n } from '../i18n/i18n'
import { AuthContext, type AuthValue } from './context'
import { deriveSession, GROUP_ID, type Access, type Identity, type Session } from './model'

async function identify(user: User): Promise<Identity> {
  const token = await user.getIdTokenResult()
  return {
    uid: user.uid,
    email: (user.email ?? '').toLowerCase(),
    emailVerified: token.claims.email_verified === true,
    provider: token.signInProvider ?? '',
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { language } = useI18n()
  const [session, setSession] = useState<Session>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopWatching: (() => void)[] = []
    let generation = 0
    const stop = () => {
      stopWatching.forEach((unsubscribe) => unsubscribe())
      stopWatching = []
    }

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      const current = ++generation
      stop()
      if (!user) return setSession({ status: 'signedOut' })
      setSession({ status: 'loading' })
      try {
        const identity = await identify(user)
        if (current !== generation) return
        if (!identity.emailVerified) return setSession({ status: 'unverified', identity })

        await ensureProfile(identity, user.displayName ?? '', document.documentElement.lang === 'en' ? 'en' : 'fr')
        // No invitation, or one that no longer applies: the person simply stays pending.
        await claimInvitation(identity).catch(() => undefined)
        if (current !== generation) return

        // Live listeners, so disabling an account takes effect on screen at once.
        let access: Access | null | undefined
        let owner: boolean | undefined
        const publish = () => {
          if (access !== undefined && owner !== undefined) setSession(deriveSession(identity, access, owner))
        }
        const fail = () => setSession({ status: 'error' })
        stopWatching = [
          onSnapshot(
            doc(db, `groups/${GROUP_ID}/access/${identity.uid}`),
            (snapshot) => {
              access = (snapshot.data() as Access | undefined) ?? null
              publish()
            },
            fail,
          ),
          onSnapshot(
            doc(db, `platformAccess/${identity.uid}`),
            (snapshot) => {
              owner = snapshot.data()?.enabled === true && snapshot.data()?.role === 'platformOwner'
              publish()
            },
            fail,
          ),
        ]
      } catch {
        if (current === generation) setSession({ status: 'error' })
      }
    })

    return () => {
      generation++
      stop()
      unsubscribeAuth()
    }
  }, [attempt])

  const refresh = useCallback(async () => {
    await auth.currentUser?.reload()
    await auth.currentUser?.getIdToken(true)
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      session,
      refresh,
      signInWithGoogle: async () => {
        const provider = new GoogleAuthProvider()
        provider.setCustomParameters({ prompt: 'select_account' })
        await signInWithPopup(auth, provider)
      },
      signIn: async (email, password) => {
        await signInWithEmailAndPassword(auth, email, password)
      },
      register: async (name, email, password) => {
        const { user } = await createUserWithEmailAndPassword(auth, email, password)
        await updateProfile(user, { displayName: name })
        auth.languageCode = language
        await sendEmailVerification(user)
      },
      resetPassword: async (email) => {
        auth.languageCode = language
        await sendPasswordResetEmail(auth, email)
      },
      resendVerification: async () => {
        auth.languageCode = language
        if (auth.currentUser) await sendEmailVerification(auth.currentUser)
      },
      signOut: async () => {
        await signOut(auth)
        if (offlineEnabled()) {
          await forgetDevice()
          window.location.reload()
        }
      },
    }),
    [session, refresh, language],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
