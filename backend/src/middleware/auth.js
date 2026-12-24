// Connexion et controle des roles avec un JWT (un badge signe par le serveur).
import { createHash, timingSafeEqual } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { apiError } from './errors.js'

// Comparaison a duree constante : le temps de reponse ne donne aucun indice sur le mot de passe.
const sameText = (a, b) => {
  const hash = (text) => createHash('sha256').update(text).digest()
  return timingSafeEqual(hash(a), hash(b))
}

export function createAuth({ users, jwtSecret, jwtExpiresIn }) {
  // Verifie nom + mot de passe et fabrique le badge.
  function login(username, password) {
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      throw apiError(400, 'ERR_VALIDATION', 'username and password are required')
    }
    const found = users.find((u) => u.username === username)
    const passwordOk = sameText(password, found?.password ?? '')
    if (!found || !found.password || !passwordOk) {
      throw apiError(401, 'ERR_UNAUTHORIZED', 'Wrong username or password')
    }
    const user = { username: found.username, role: found.role, org: found.org }
    return { token: jwt.sign(user, jwtSecret, { algorithm: 'HS256', expiresIn: jwtExpiresIn }), user }
  }

  // requireRole('regulator') : badge valide + bon role. requireRole() : badge valide suffit.
  function requireRole(...roles) {
    return (req, _res, next) => {
      const [scheme, token] = (req.headers.authorization || '').split(' ')
      let payload
      try {
        if (scheme !== 'Bearer') throw new Error('no token')
        payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] })
      } catch {
        return next(apiError(401, 'ERR_UNAUTHORIZED', 'Missing or invalid token'))
      }
      if (roles.length > 0 && !roles.includes(payload.role)) {
        return next(apiError(403, 'ERR_FORBIDDEN', `Role ${payload.role} cannot do this`))
      }
      req.user = { username: payload.username, role: payload.role, org: payload.org }
      next()
    }
  }

  return { login, requireRole }
}
