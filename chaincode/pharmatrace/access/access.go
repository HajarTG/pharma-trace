// Package access repond a deux questions : qui appelle, et a-t-il le droit ?
package access

import (
	"fmt"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

// Organisations (identifiants MSP) et roles (attribut "role" du certificat).
const (
	ManufacturerMSP = "ManufacturerMSP"
	DistributorMSP  = "DistributorMSP"
	PharmacyMSP     = "PharmacyMSP"
	RegulatorMSP    = "RegulatorMSP"

	RoleManufacturer = "manufacturer"
	RoleDistributor  = "distributor"
	RolePharmacy     = "pharmacy"
	RoleRegulator    = "regulator"
	RoleSensor       = "sensor"
)

// roleOfOrg : le role normal d'un utilisateur de chaque organisation.
var roleOfOrg = map[string]string{
	ManufacturerMSP: RoleManufacturer,
	DistributorMSP:  RoleDistributor,
	PharmacyMSP:     RolePharmacy,
	RegulatorMSP:    RoleRegulator,
}

// Codes d'erreur. L'API les traduit en statut HTTP (400, 403, 404, 409).
const (
	ErrValidation    = "ERR_VALIDATION"
	ErrForbidden     = "ERR_FORBIDDEN"
	ErrNotFound      = "ERR_NOT_FOUND"
	ErrAlreadyExists = "ERR_ALREADY_EXISTS"
	ErrInvalidState  = "ERR_INVALID_STATE"
)

// Fail fabrique une erreur "CODE: message".
func Fail(code, format string, args ...any) error {
	return fmt.Errorf("%s: %s", code, fmt.Sprintf(format, args...))
}

// Caller est l'utilisateur qui a signe la transaction. Ces informations viennent
// de son certificat, verifie par Fabric : il ne peut pas les inventer.
type Caller struct {
	Username string
	Org      string
	Role     string
}

// GetCaller lit l'identite de l'appelant.
func GetCaller(ctx contractapi.TransactionContextInterface) (*Caller, error) {
	identity := ctx.GetClientIdentity()
	org, err := identity.GetMSPID()
	if err != nil {
		return nil, Fail(ErrForbidden, "cannot read the caller organization: %v", err)
	}
	role, _, err := identity.GetAttributeValue("role")
	if err != nil {
		return nil, Fail(ErrForbidden, "cannot read the caller role: %v", err)
	}
	username, _, err := identity.GetAttributeValue("hf.EnrollmentID")
	if err != nil {
		return nil, Fail(ErrForbidden, "cannot read the caller name: %v", err)
	}
	return &Caller{Username: username, Org: org, Role: role}, nil
}

// IsOrgUser : membre normal de cette organisation (un capteur n'en est pas un).
func (c *Caller) IsOrgUser(org string) bool {
	return c.Org == org && c.Role != "" && c.Role == roleOfOrg[org]
}

// RequireOrg renvoie l'appelant s'il est un utilisateur de cette organisation.
func RequireOrg(ctx contractapi.TransactionContextInterface, org string) (*Caller, error) {
	caller, err := GetCaller(ctx)
	if err != nil {
		return nil, err
	}
	if !caller.IsOrgUser(org) {
		return nil, Fail(ErrForbidden, "only a user of %s can do this", org)
	}
	return caller, nil
}
