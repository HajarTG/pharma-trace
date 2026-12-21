package contract

import "fmt"

// Error codes understood by the API (contracts/data-model.md). Person 1's access/ package may replace these helpers.
const (
	ErrValidation    = "ERR_VALIDATION"
	ErrNotFound      = "ERR_NOT_FOUND"
	ErrForbidden     = "ERR_FORBIDDEN"
	ErrAlreadyExists = "ERR_ALREADY_EXISTS"
	ErrInvalidState  = "ERR_INVALID_STATE"
)

// codedError builds an error whose message starts with the code, so the backend can map it to an HTTP status.
func codedError(code, format string, args ...any) error {
	return fmt.Errorf("%s: %s", code, fmt.Sprintf(format, args...))
}
