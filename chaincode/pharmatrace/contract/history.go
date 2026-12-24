package contract

// Historique complet d'un lot (creation, documents, certification,
// transferts, temperatures, alertes, rappel), du plus ancien au plus recent.

import (
	"encoding/json"
	"sort"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

	"pharmatrace/access"
	"pharmatrace/model"
)

// historyEvent est une ligne de l'historique.
type historyEvent struct {
	Type      string         `json:"type"`
	Timestamp string         `json:"timestamp"`
	Actor     string         `json:"actor"`
	Org       string         `json:"org"`
	TxID      string         `json:"txId"`
	Data      map[string]any `json:"data"`
}

type batchHistory struct {
	BatchID string         `json:"batchId"`
	Events  []historyEvent `json:"events"`
}

// On ne lit ici que les champs utiles des documents de la Personne 3.
type historyDocument struct {
	DocID         string `json:"docId"`
	DocumentType  string `json:"documentType"`
	Filename      string `json:"filename"`
	UploadedBy    string `json:"uploadedBy"`
	UploadedByOrg string `json:"uploadedByOrg"`
	UploadedAt    string `json:"uploadedAt"`
	TxID          string `json:"txId"`
}

// GetBatchHistory reunit toutes les sources et les trie par date.
func (c *PharmaContract) GetBatchHistory(ctx contractapi.TransactionContextInterface, batchID string) (string, error) {
	if _, err := model.GetBatch(ctx, batchID); err != nil {
		return "", err
	}

	alerts, err := model.List[model.Alert](ctx, model.KeyAlert, batchID)
	if err != nil {
		return "", err
	}
	events, err := batchStatusEvents(ctx, batchID, alerts)
	if err != nil {
		return "", err
	}

	documents, err := model.List[historyDocument](ctx, model.KeyDocument, batchID)
	if err != nil {
		return "", err
	}
	for _, d := range documents {
		events = append(events, historyEvent{
			Type: "DOCUMENT_ADDED", Timestamp: d.UploadedAt, Actor: d.UploadedBy, Org: d.UploadedByOrg, TxID: d.TxID,
			Data: map[string]any{"docId": d.DocID, "documentType": d.DocumentType, "filename": d.Filename},
		})
	}

	transfers, err := model.List[model.TransferEvent](ctx, model.KeyTransfer, batchID)
	if err != nil {
		return "", err
	}
	for _, t := range transfers {
		eventType, org := "BATCH_SHIPPED", t.FromOrg
		if t.Type == model.TransferReceived {
			eventType, org = "BATCH_RECEIVED", t.ToOrg
		}
		events = append(events, historyEvent{
			Type: eventType, Timestamp: t.Timestamp, Actor: t.Actor, Org: org, TxID: t.TxID,
			Data: map[string]any{"fromOrg": t.FromOrg, "toOrg": t.ToOrg, "location": t.Location, "notes": t.Notes},
		})
	}

	readings, err := model.List[model.TemperatureReading](ctx, model.KeyTemperature, batchID)
	if err != nil {
		return "", err
	}
	for _, r := range readings {
		events = append(events, historyEvent{
			Type: "TEMPERATURE_READING", Timestamp: r.RecordedAt, Actor: r.SensorID, TxID: r.TxID,
			Data: map[string]any{
				"readingId": r.ReadingID, "temperatureC": r.TemperatureC, "outOfRange": r.OutOfRange,
				"measuredAt": r.MeasuredAt, "location": r.Location,
			},
		})
	}

	for _, a := range alerts {
		if a.AlertType != model.AlertTemperatureExcursion {
			continue // le rappel est deja donne par le changement de statut
		}
		events = append(events, historyEvent{
			Type: "TEMPERATURE_ALERT", Timestamp: a.Timestamp, TxID: a.TxID,
			Data: map[string]any{
				"alertId": a.AlertID, "readingId": a.ReadingID, "temperatureC": a.TemperatureC,
				"allowedMinC": a.AllowedMinC, "allowedMaxC": a.AllowedMaxC,
			},
		})
	}

	// Tri stable : a date egale, l'ordre d'ajout ci-dessus est conserve
	// (la mesure apparait donc avant l'alerte qu'elle a declenchee).
	sort.SliceStable(events, func(i, j int) bool { return events[i].Timestamp < events[j].Timestamp })
	return model.ToJSON(batchHistory{BatchID: batchID, Events: events})
}

// batchStatusEvents retrouve la creation, la certification et le rappel grace a
// GetHistoryForKey : Fabric garde toutes les anciennes versions d'une cle.
func batchStatusEvents(ctx contractapi.TransactionContextInterface, batchID string, alerts []model.Alert) ([]historyEvent, error) {
	key, err := model.BatchKey(ctx, batchID)
	if err != nil {
		return nil, err
	}
	iterator, err := ctx.GetStub().GetHistoryForKey(key)
	if err != nil {
		return nil, err
	}
	defer iterator.Close()

	recallReason := ""
	for _, a := range alerts {
		if a.AlertType == model.AlertBatchRecalled {
			recallReason = a.Reason
		}
	}

	events := []historyEvent{}
	for iterator.HasNext() {
		version, err := iterator.Next()
		if err != nil {
			return nil, err
		}
		if version.IsDelete {
			continue
		}
		var batch model.Batch
		if err := json.Unmarshal(version.Value, &batch); err != nil {
			return nil, err
		}
		event := historyEvent{
			Timestamp: version.Timestamp.AsTime().UTC().Format(model.TimeFormat),
			TxID:      version.TxId,
			Data:      map[string]any{},
		}
		switch batch.Status {
		case model.StatusCreated:
			event.Type, event.Actor, event.Org = "BATCH_CREATED", batch.CreatedBy, batch.ManufacturerOrg
			event.Data["drugName"], event.Data["lotNumber"] = batch.DrugName, batch.LotNumber
		case model.StatusCertified:
			// Seul le regulateur peut certifier ou rappeler un lot.
			event.Type, event.Org = "BATCH_CERTIFIED", access.RegulatorMSP
		case model.StatusRecalled:
			event.Type, event.Org = "BATCH_RECALLED", access.RegulatorMSP
			event.Data["reason"] = recallReason
		default:
			continue
		}
		events = append(events, event)
	}

	// Un meme statut peut apparaitre dans plusieurs versions du lot : on garde
	// seulement la premiere version de chaque statut.
	sort.SliceStable(events, func(i, j int) bool { return events[i].Timestamp < events[j].Timestamp })
	seen := map[string]bool{}
	first := []historyEvent{}
	for _, e := range events {
		if !seen[e.Type] {
			seen[e.Type] = true
			first = append(first, e)
		}
	}
	return first, nil
}
