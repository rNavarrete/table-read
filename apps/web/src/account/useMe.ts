import { useEffect, useState } from 'react'
import type { Me } from 'contract'
import { getMe } from './api'

/** `GET /me`, or null until it answers (or if it can't be reached). */
export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null)
  useEffect(() => {
    let cancelled = false
    Promise.resolve()
      .then(getMe)
      .then((value) => {
        if (!cancelled) setMe(value)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return me
}
