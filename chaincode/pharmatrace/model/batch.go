// Package model contient la forme des donnees enregistrees sur la blockchain
// (contracts/data-model.md) et les outils pour les lire et les ecrire.
package model

// Statuts d'un lot.
const (
	StatusCreated     = "CREATED"
	StatusCertified   = "CERTIFIED"
	StatusInTransit   = "IN_TRANSIT"
	StatusInStock     = "IN_STOCK"
	StatusCompromised = "COMPROMISED"
	StatusRecalled    = "RECALLED"
)

// Types de transfert.
const (
	TransferShipped  = "SHIPPED"
	TransferReceived = "RECEIVED"
)

// Batch est un lot de medicaments.
type Batch struct {
	DocType             string  `json:"docType"`
	BatchID             string  `json:"batchId"`
	GTIN                string  `json:"gtin"`
	DrugName            string  `json:"drugName"`
	LotNumber           string  `json:"lotNumber"`
	ManufacturerOrg     string  `json:"manufacturerOrg"`
	Quantity            int     `json:"quantity"`
	ManufactureDate     string  `json:"manufactureDate"`
	ExpiryDate          string  `json:"expiryDate"`
	StorageMinC         float64 `json:"storageMinC"`
	StorageMaxC         float64 `json:"storageMaxC"`
	Status              string  `json:"status"`
	CurrentOwnerOrg     string  `json:"currentOwnerOrg"`
	PendingRecipientOrg string  `json:"pendingRecipientOrg"` // rempli seulement pendant IN_TRANSIT
	ExcursionCount      int     `json:"excursionCount"`
	CertifiedAt         string  `json:"certifiedAt"` // vide tant que le lot n'est pas certifie
	CreatedBy           string  `json:"createdBy"`
	CreatedAt           string  `json:"createdAt"`
	UpdatedAt           string  `json:"updatedAt"`
}

// IsFinal : un lot compromis ou rappele ne peut plus circuler.
func (b *Batch) IsFinal() bool {
	return b.Status == StatusCompromised || b.Status == StatusRecalled
}

// AddExcursion compte une mesure hors limites et compromet le lot au seuil donne.
func (b *Batch) AddExcursion(max int) {
	b.ExcursionCount++
	if b.ExcursionCount >= max {
		b.Status = StatusCompromised
	}
}

// TransferEvent est un envoi ou une reception.
type TransferEvent struct {
	DocType   string `json:"docType"`
	EventID   string `json:"eventId"`
	BatchID   string `json:"batchId"`
	Type      string `json:"type"`
	FromOrg   string `json:"fromOrg"`
	ToOrg     string `json:"toOrg"`
	Location  string `json:"location"`
	Notes     string `json:"notes"`
	Actor     string `json:"actor"`
	Timestamp string `json:"timestamp"`
	TxID      string `json:"txId"`
}
