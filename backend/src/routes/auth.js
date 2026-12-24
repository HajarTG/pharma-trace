// POST /auth/login
import { Router } from 'express'

export function authRouter({ auth }) {
  const router = Router()
  router.post('/auth/login', (req, res) => {
    res.json(auth.login(req.body?.username, req.body?.password))
  })
  return router
}
