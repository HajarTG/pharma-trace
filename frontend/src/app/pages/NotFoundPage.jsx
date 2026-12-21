import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="page narrow">
      <h1>Page not found</h1>
      <p className="muted">The address does not match any page.</p>
      <p>
        <Link to="/">Back to home</Link>
      </p>
    </div>
  )
}
