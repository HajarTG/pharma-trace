package contract

// Vie d'un lot : creer, certifier, expedier, recevoir, rappeler, chercher.
//
//	CREATED -> CERTIFIED -> IN_TRANSIT -> IN_STOCK -> IN_TRANSIT -> ...
//	(COMPROMISED et RECALLED sont definitifs)

import (
	"encoding/json"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

	"pharmatrace/access"
	"pharmatrace/model"
)

// minDocumentsToCertify : un lot sans document ne peut pas etre certifie.
const minDocumentsToCertify = 1

var (
	batchIDFormat = regexp.MustCompile(`^BATCH-[0-9]{4}-[0-9]{4}$`)
	gtinFormat    = regexp.MustCompile(`^[0-9]{8,14}$`)
)

// batchInput est ce que l'API envoie pour creer un lot. Les pointeurs servent a
// distinguer "0" (valide) de "champ oublie" (erreur).
type batchInput struct {
	BatchID         string   `json:"batchId"`
	GTIN            string   `json:"gtin"`
	DrugName        string   `json:"drugName"`
	LotNumber       string   `json:"lotNumber"`
	Quantity        int      `json:"quantity"`
	ManufactureDate string   `json:"manufactureDate"`
	ExpiryDate      string   `json:"expiryDate"`
	StorageMinC     *float64 `json:"storageMinC"`
	StorageMaxC     *float64 `json:"storageMaxC"`
}

func (in *batchInput) validate() error {
	fail := func(message string) error { return access.Fail(access.ErrValidation, "%s", message) }
	if !batchIDFormat.MatchString(in.BatchID) {
		return fail("batchId must look like BATCH-2026-0001")
	}
	if !gtinFormat.MatchString(in.GTIN) {
		return fail("gtin must contain 8 to 14 digits")
	}
	if strings.TrimSpace(in.DrugName) == "" || strings.TrimSpace(in.LotNumber) == "" {
		return fail("drugName and lotNumber are required")
	}
	if in.Quantity < 1 {
		return fail("quantity must be at least 1")
	}
	made, err1 := time.Parse("2006-01-02", in.ManufactureDate)
	expires, err2 := time.Parse("2006-01-02", in.ExpiryDate)
	if err1 != nil || err2 != nil {
		return fail("manufactureDate and expiryDate must look like 2026-11-20")
	}
	if !expires.After(made) {
		return fail("expiryDate must be after manufactureDate")
	}
	if in.StorageMinC == nil || in.StorageMaxC == nil {
		return fail("storageMinC and storageMaxC are required")
	}
	if *in.StorageMinC >= *in.StorageMaxC {
		return fail("storageMinC must be lower than storageMaxC")
	}
	return nil
}

// CreateBatch enregistre un nouveau lot (fabricant).
func (c *PharmaContract) CreateBatch(ctx contractapi.TransactionContextInterface, batchJSON string) (string, error) {
	caller, err := access.RequireOrg(ctx, access.ManufacturerMSP)
	if err != nil {
		return "", err
	}
	var in batchInput
	if err := json.Unmarshal([]byte(batchJSON), &in); err != nil {
		return "", access.Fail(access.ErrValidation, "invalid JSON: %v", err)
	}
	if err := in.validate(); err != nil {
		return "", err
	}
	existing, err := model.FindBatch(ctx, in.BatchID)
	if err != nil {
		return "", err
	}
	if existing != nil {
		return "", access.Fail(access.ErrAlreadyExists, "batch %s already exists", in.BatchID)
	}
	now, err := model.TxTime(ctx)
	if err != nil {
		return "", err
	}
	// Le statut, le proprietaire et les dates sont fixes ici, jamais par l'appelant.
	return saveAndEmit(ctx, "BatchCreated", &model.Batch{
		DocType: "batch", BatchID: in.BatchID, GTIN: in.GTIN, DrugName: in.DrugName, LotNumber: in.LotNumber,
		ManufacturerOrg: caller.Org, Quantity: in.Quantity, ManufactureDate: in.ManufactureDate, ExpiryDate: in.ExpiryDate,
		StorageMinC: *in.StorageMinC, StorageMaxC: *in.StorageMaxC,
		Status: model.StatusCreated, CurrentOwnerOrg: caller.Org, CreatedBy: caller.Username, CreatedAt: now,
	})
}

// CertifyBatch valide un lot (regulateur). Il faut au moins un document.
func (c *PharmaContract) CertifyBatch(ctx contractapi.TransactionContextInterface, batchID string) (string, error) {
	if _, err := access.RequireOrg(ctx, access.RegulatorMSP); err != nil {
		return "", err
	}
	batch, err := model.GetBatch(ctx, batchID)
	if err != nil {
		return "", err
	}
	if batch.Status != model.StatusCreated {
		return "", access.Fail(access.ErrInvalidState, "batch is %s, only a CREATED batch can be certified", batch.Status)
	}
	// On compte directement les cles DOC ecrites par AddDocument (Personne 3).
	documents, err := model.List[json.RawMessage](ctx, model.KeyDocument, batchID)
	if err != nil {
		return "", err
	}
	if len(documents) < minDocumentsToCertify {
		return "", access.Fail(access.ErrInvalidState, "at least one document is needed before certification")
	}
	if batch.CertifiedAt, err = model.TxTime(ctx); err != nil {
		return "", err
	}
	batch.Status = model.StatusCertified
	return saveAndEmit(ctx, "BatchCertified", batch)
}

// ShipBatch envoie le lot a une autre organisation (detenteur actuel).
func (c *PharmaContract) ShipBatch(ctx contractapi.TransactionContextInterface, batchID, toOrg, location, notes string) (string, error) {
	caller, err := access.GetCaller(ctx)
	if err != nil {
		return "", err
	}
	batch, err := model.GetBatch(ctx, batchID)
	if err != nil {
		return "", err
	}
	if !caller.IsOrgUser(batch.CurrentOwnerOrg) {
		return "", access.Fail(access.ErrForbidden, "only the current owner (%s) can ship this batch", batch.CurrentOwnerOrg)
	}
	if batch.Status != model.StatusCertified && batch.Status != model.StatusInStock {
		return "", access.Fail(access.ErrInvalidState, "batch is %s, it must be CERTIFIED or IN_STOCK to be shipped", batch.Status)
	}
	if toOrg != access.DistributorMSP && toOrg != access.PharmacyMSP {
		return "", access.Fail(access.ErrValidation, "toOrg must be DistributorMSP or PharmacyMSP")
	}
	if toOrg == batch.CurrentOwnerOrg {
		return "", access.Fail(access.ErrValidation, "the batch is already held by %s", toOrg)
	}
	batch.Status = model.StatusInTransit
	batch.PendingRecipientOrg = toOrg
	if err := putTransfer(ctx, model.TransferShipped, batch, caller, location, notes); err != nil {
		return "", err
	}
	return saveAndEmit(ctx, "BatchShipped", batch)
}

// ReceiveBatch confirme l'arrivee du lot (destinataire prevu uniquement).
func (c *PharmaContract) ReceiveBatch(ctx contractapi.TransactionContextInterface, batchID, location, notes string) (string, error) {
	caller, err := access.GetCaller(ctx)
	if err != nil {
		return "", err
	}
	batch, err := model.GetBatch(ctx, batchID)
	if err != nil {
		return "", err
	}
	if batch.Status != model.StatusInTransit {
		return "", access.Fail(access.ErrInvalidState, "batch is %s, it must be IN_TRANSIT to be received", batch.Status)
	}
	if !caller.IsOrgUser(batch.PendingRecipientOrg) {
		return "", access.Fail(access.ErrForbidden, "this batch is addressed to %s", batch.PendingRecipientOrg)
	}
	if err := putTransfer(ctx, model.TransferReceived, batch, caller, location, notes); err != nil {
		return "", err
	}
	batch.Status = model.StatusInStock
	batch.CurrentOwnerOrg = batch.PendingRecipientOrg
	batch.PendingRecipientOrg = ""
	return saveAndEmit(ctx, "BatchReceived", batch)
}

// RecallBatch retire un lot du marche (regulateur) et cree une alerte.
func (c *PharmaContract) RecallBatch(ctx contractapi.TransactionContextInterface, batchID, reason string) (string, error) {
	if _, err := access.RequireOrg(ctx, access.RegulatorMSP); err != nil {
		return "", err
	}
	if strings.TrimSpace(reason) == "" {
		return "", access.Fail(access.ErrValidation, "reason is required")
	}
	batch, err := model.GetBatch(ctx, batchID)
	if err != nil {
		return "", err
	}
	if batch.IsFinal() {
		return "", access.Fail(access.ErrInvalidState, "batch is already %s", batch.Status)
	}
	now, err := model.TxTime(ctx)
	if err != nil {
		return "", err
	}
	alert := model.Alert{
		DocType: "alert", AlertID: model.NewID(ctx, "AL-"), BatchID: batchID, AlertType: model.AlertBatchRecalled,
		AllowedMinC: batch.StorageMinC, AllowedMaxC: batch.StorageMaxC, Reason: reason, Timestamp: now, TxID: ctx.GetStub().GetTxID(),
	}
	if err := model.Put(ctx, alert, model.KeyAlert, batchID, alert.AlertID); err != nil {
		return "", err
	}
	batch.Status = model.StatusRecalled
	return saveAndEmit(ctx, "BatchRecalled", batch)
}

// GetBatch renvoie un lot.
func (c *PharmaContract) GetBatch(ctx contractapi.TransactionContextInterface, batchID string) (string, error) {
	batch, err := model.GetBatch(ctx, batchID)
	if err != nil {
		return "", err
	}
	return model.ToJSON(batch)
}

type batchFilter struct {
	Status   string `json:"status"`
	OwnerOrg string `json:"ownerOrg"`
	Q        string `json:"q"` // texte libre : medicament, numero de lot ou identifiant
	Limit    int    `json:"limit"`
	Offset   int    `json:"offset"`
}

type batchPage struct {
	Items  []model.Batch `json:"items"`
	Total  int           `json:"total"`
	Limit  int           `json:"limit"`
	Offset int           `json:"offset"`
}

// QueryBatches cherche des lots, les plus recents d'abord.
func (c *PharmaContract) QueryBatches(ctx contractapi.TransactionContextInterface, filterJSON string) (string, error) {
	filter := batchFilter{Limit: 20}
	if filterJSON != "" {
		if err := json.Unmarshal([]byte(filterJSON), &filter); err != nil {
			return "", access.Fail(access.ErrValidation, "invalid JSON: %v", err)
		}
	}
	if filter.Limit < 1 || filter.Limit > 100 || filter.Offset < 0 {
		return "", access.Fail(access.ErrValidation, "limit must be between 1 and 100, offset must be 0 or more")
	}

	// CouchDB filtre le statut et l'organisation (index dans META-INF)...
	selector := map[string]any{"docType": "batch"}
	if filter.Status != "" {
		selector["status"] = filter.Status
	}
	if filter.OwnerOrg != "" {
		selector["currentOwnerOrg"] = filter.OwnerOrg
	}
	found, err := model.Query[model.Batch](ctx, selector)
	if err != nil {
		return "", err
	}

	// ... et le texte libre est filtre ici, sans tenir compte des majuscules.
	kept := []model.Batch{}
	q := strings.ToLower(strings.TrimSpace(filter.Q))
	for _, b := range found {
		if strings.Contains(strings.ToLower(b.DrugName+"\n"+b.LotNumber+"\n"+b.BatchID), q) {
			kept = append(kept, b)
		}
	}
	sort.Slice(kept, func(i, j int) bool {
		if kept[i].CreatedAt != kept[j].CreatedAt {
			return kept[i].CreatedAt > kept[j].CreatedAt
		}
		return kept[i].BatchID > kept[j].BatchID
	})

	page := batchPage{Items: []model.Batch{}, Total: len(kept), Limit: filter.Limit, Offset: filter.Offset}
	if filter.Offset < len(kept) {
		page.Items = kept[filter.Offset:min(filter.Offset+filter.Limit, len(kept))]
	}
	return model.ToJSON(page)
}

// ---------- Outils internes ----------

func saveAndEmit(ctx contractapi.TransactionContextInterface, event string, batch *model.Batch) (string, error) {
	if err := model.SaveBatch(ctx, batch); err != nil {
		return "", err
	}
	if err := model.Emit(ctx, event, batch); err != nil {
		return "", err
	}
	return model.ToJSON(batch)
}

// putTransfer enregistre l'envoi ou la reception. A appeler avant de changer le
// proprietaire : les deux evenements gardent ainsi le meme expediteur et destinataire.
func putTransfer(ctx contractapi.TransactionContextInterface, kind string, batch *model.Batch, caller *access.Caller, location, notes string) error {
	now, err := model.TxTime(ctx)
	if err != nil {
		return err
	}
	event := model.TransferEvent{
		DocType: "transferEvent", EventID: model.NewID(ctx, "TE-"), BatchID: batch.BatchID, Type: kind,
		FromOrg: batch.CurrentOwnerOrg, ToOrg: batch.PendingRecipientOrg, Location: location, Notes: notes,
		Actor: caller.Username, Timestamp: now, TxID: ctx.GetStub().GetTxID(),
	}
	return model.Put(ctx, event, model.KeyTransfer, batch.BatchID, now, event.EventID)
}
