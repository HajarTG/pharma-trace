package contract

// Pure on-chain authenticity verdict (no Fabric imports). VerifyBatch in verify.go feeds it with ledger data.
// Priority (highest first): NOT_FOUND > RECALLED > COMPROMISED > SUSPICIOUS > AUTHENTIC.

import "time"

const (
	VerdictAuthentic   = "AUTHENTIC"
	VerdictSuspicious  = "SUSPICIOUS"
	VerdictCompromised = "COMPROMISED"
	VerdictRecalled    = "RECALLED"
	VerdictNotFound    = "NOT_FOUND"

	ReasonNotCertified         = "NOT_CERTIFIED"
	ReasonExpired              = "EXPIRED"
	ReasonCustodyInconsistent  = "CUSTODY_INCONSISTENT"
	ReasonTemperatureExcursion = "TEMPERATURE_EXCURSION"
	ReasonRecalled             = "RECALLED"
	reasonDocumentHashMismatch = "DOCUMENT_HASH_MISMATCH" // added by the API, which can read IPFS
)

// batchView holds only the Batch fields that the verdict needs. Reading them through our own small struct keeps
// this file independent of Person 1's model/batch.go.
type batchView struct {
	BatchID             string `json:"batchId"`
	ManufacturerOrg     string `json:"manufacturerOrg"`
	Status              string `json:"status"`
	CurrentOwnerOrg     string `json:"currentOwnerOrg"`
	PendingRecipientOrg string `json:"pendingRecipientOrg"`
	ExpiryDate          string `json:"expiryDate"` // YYYY-MM-DD
	ExcursionCount      int    `json:"excursionCount"`
	CertifiedAt         string `json:"certifiedAt"` // proposed field (data-model.md #7); empty if the batch has none
}

type transferEventView struct {
	Type    string `json:"type"` // SHIPPED or RECEIVED
	FromOrg string `json:"fromOrg"`
	ToOrg   string `json:"toOrg"`
}

type VerdictSummary struct {
	Status            string `json:"status,omitempty"`
	CurrentOwnerOrg   string `json:"currentOwnerOrg,omitempty"`
	Certified         bool   `json:"certified"`
	ExcursionCount    int    `json:"excursionCount"`
	Expired           bool   `json:"expired"`
	DocumentsVerified int    `json:"documentsVerified"` // always 0 here: only the API can re-hash files from IPFS
	DocumentsTotal    int    `json:"documentsTotal"`
}

type VerdictResult struct {
	BatchID   string         `json:"batchId"`
	Verdict   string         `json:"verdict"`
	Reasons   []string       `json:"reasons"`
	Summary   VerdictSummary `json:"summary"`
	CheckedAt string         `json:"checkedAt"`
}

func isFinalStatus(s string) bool { return s == "COMPROMISED" || s == "RECALLED" }

// wasCertified: a batch is certified once the regulator certified it. Recalled or compromised batches can come from
// either CREATED or CERTIFIED, so for them only certifiedAt can tell.
func wasCertified(b *batchView) bool {
	switch b.Status {
	case "CERTIFIED", "IN_TRANSIT", "IN_STOCK":
		return true
	case "COMPROMISED", "RECALLED":
		return b.CertifiedAt != ""
	default:
		return b.CertifiedAt != ""
	}
}

// custodyConsistent replays the transfer events (oldest first) and checks that they form a valid chain that ends
// where the batch says it is.
func custodyConsistent(b *batchView, events []transferEventView) bool {
	owner := b.ManufacturerOrg
	inTransit := false
	pending := ""

	for _, e := range events {
		switch e.Type {
		case "SHIPPED":
			if inTransit || e.FromOrg != owner || e.ToOrg == "" || e.ToOrg == e.FromOrg {
				return false
			}
			inTransit, pending = true, e.ToOrg
		case "RECEIVED":
			if !inTransit || e.FromOrg != owner || e.ToOrg != pending {
				return false
			}
			owner, inTransit = pending, false
		default:
			return false
		}
	}

	if b.CurrentOwnerOrg != owner {
		return false
	}
	switch b.Status {
	case "CREATED", "CERTIFIED":
		return len(events) == 0
	case "IN_TRANSIT":
		return inTransit && b.PendingRecipientOrg == pending
	case "IN_STOCK":
		return !inTransit && len(events) > 0
	}
	return true // COMPROMISED / RECALLED can happen at any point of the chain
}

// computeVerdict returns the on-chain verdict. batch == nil means there is no record: NOT_FOUND.
func computeVerdict(batchID string, batch *batchView, events []transferEventView, docCount int, now time.Time) VerdictResult {
	res := VerdictResult{BatchID: batchID, Reasons: []string{}, CheckedAt: formatTime(now)}
	if batch == nil {
		res.Verdict = VerdictNotFound
		return res
	}

	certified := wasCertified(batch)
	expired := batch.ExpiryDate != "" && now.UTC().Format("2006-01-02") > batch.ExpiryDate
	custodyOK := custodyConsistent(batch, events)

	if batch.Status == "RECALLED" {
		res.Reasons = append(res.Reasons, ReasonRecalled)
	}
	if batch.Status == "COMPROMISED" {
		res.Reasons = append(res.Reasons, ReasonTemperatureExcursion)
	}
	// Recalled or compromised batches already have their main reason: do not add a doubtful "not certified".
	if !certified && !isFinalStatus(batch.Status) {
		res.Reasons = append(res.Reasons, ReasonNotCertified)
	}
	if expired {
		res.Reasons = append(res.Reasons, ReasonExpired)
	}
	if !custodyOK {
		res.Reasons = append(res.Reasons, ReasonCustodyInconsistent)
	}

	switch {
	case batch.Status == "RECALLED":
		res.Verdict = VerdictRecalled
	case batch.Status == "COMPROMISED":
		res.Verdict = VerdictCompromised
	case !certified || expired || !custodyOK:
		res.Verdict = VerdictSuspicious
	default:
		res.Verdict = VerdictAuthentic
	}

	res.Summary = VerdictSummary{
		Status:          batch.Status,
		CurrentOwnerOrg: batch.CurrentOwnerOrg,
		Certified:       certified,
		ExcursionCount:  batch.ExcursionCount,
		Expired:         expired,
		DocumentsTotal:  docCount,
	}
	return res
}
