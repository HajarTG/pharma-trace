// Toutes les erreurs de l'API sortent d'ici, dans le meme format :
// { "error": { "code": "...", "message": "...", "details": {} } }

export function apiError(status, code, message, details) {
  return Object.assign(new Error(message), { status, code, details })
}

export function notFoundHandler(req, _res, next) {
  next(apiError(404, 'ERR_NOT_FOUND', `Unknown route ${req.method} ${req.path}`))
}

// Express reconnait un middleware d'erreur a ses 4 parametres : il faut garder "_next".
export function errorHandler(err, _req, res, _next) {
  let { status, code, message, details } = err

  if (err.name === 'MulterError' || (status >= 400 && status < 500 && !String(code).startsWith('ERR_'))) {
    // JSON mal ecrit, corps trop gros, fichier refuse par multer...
    status = status || 400
    code = 'ERR_VALIDATION'
  }
  if (!status || !code) {
    // Erreur imprevue : le detail va dans le terminal, jamais chez l'utilisateur.
    console.error(err)
    status = 500
    code = 'ERR_INTERNAL'
    message = 'Internal error'
    details = undefined
  }
  res.status(status).json({ error: { code, message, details: details || {} } })
}
