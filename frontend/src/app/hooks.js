import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Runs an async function when `deps` change. Ignores results of outdated calls.
 *   const { data, error, loading, reload } = useAsync(() => api.get('/batches'), [])
 */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const fnRef = useRef(fn)
  fnRef.current = fn
  const counter = useRef(0)

  const run = useCallback(() => {
    const id = ++counter.current
    setState((s) => ({ ...s, loading: true, error: null }))
    return Promise.resolve()
      .then(() => fnRef.current())
      .then(
        (data) => {
          if (id === counter.current) setState({ data, error: null, loading: false })
        },
        (error) => {
          if (id === counter.current) setState({ data: null, error, loading: false })
        },
      )
  }, [])

  useEffect(() => {
    run()
    return () => {
      counter.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { ...state, reload: run }
}
