package contract

// Enregistrement des temperatures, regle du froid et alertes.

import (
	"encoding/json"
	"sort"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

	"pharmatrace/access"
	"pharmatrace/model"
)

// MaxExcursions : nombre de mesures hors limites a partir duquel le lot est
// declare COMPROMISED. C'est le seul endroit a changer pour assouplir la regle.
const MaxExcursions = 1

// temperatureInput est ce que l'API envoie. TemperatureC est un pointeur pour
// distinguer "0 degre" (valide) de "champ oublie" (erreur).
type temperatureInput struct {
	BatchID      string   `json:"batchId"`
	SensorID     string   `json:"sensorId"`
	TemperatureC *float64 `json:"temperatureC"`
	HumidityPct  *float64 `json:"humidityPct"`
	MeasuredAt   string   `json:"measuredAt"`
	Location     string   `json:"location"`
}

// recordResult est la reponse de RecordTemperature.
type recordResult struct {
	Reading     model.TemperatureReading `json:"reading"`
	Alert       *model.Alert             `json:"alert"` // null si tout va bien
	BatchStatus string                   `json:"batchStatus"`
}

// ---------- Fonctions appelables depuis l'exterieur ----------

// RecordTemperature enregistre une mesure et applique la regle du froid.
func (c *PharmaContract) RecordTemperature(ctx contractapi.TransactionContextInterface, readingJSON string) (string, error) {
	// 1. Verifier les donnees recues.
	input, err := parseTemperatureInput(readingJSON)
	if err != nil {
		return "", err
	}

	// 2. Lire le lot et verifier que l'appelant a le droit d'ecrire.
	batch, err := model.GetBatch(ctx, input.BatchID)
	if err != nil {
		return "", err
	}
	if err := checkCanRecord(ctx, batch); err != nil {
		return "", err
	}
	if batch.Status == model.StatusRecalled {
		return "", access.Fail(access.ErrInvalidState, "batch %s is RECALLED, no more readings", batch.BatchID)
	}

	// 3. Construire la mesure. L'heure et l'identifiant viennent de la
	// transaction : tous les peers doivent obtenir exactement le meme resultat.
	now, err := model.TxTime(ctx)
	if err != nil {
		return "", err
	}
	txID := ctx.GetStub().GetTxID()
	reading := model.TemperatureReading{
		DocType:      "temperatureReading",
		ReadingID:    model.NewID(ctx, "TR-"),
		BatchID:      batch.BatchID,
		SensorID:     input.SensorID,
		TemperatureC: *input.TemperatureC,
		HumidityPct:  input.HumidityPct,
		MeasuredAt:   input.MeasuredAt,
		Location:     input.Location,
		OutOfRange:   isOutOfRange(*input.TemperatureC, batch.StorageMinC, batch.StorageMaxC),
		RecordedAt:   now,
		TxID:         txID,
	}
	if err := model.Put(ctx, reading, model.KeyTemperature, batch.BatchID, reading.MeasuredAt, reading.ReadingID); err != nil {
		return "", err
	}
	result := recordResult{Reading: reading, BatchStatus: batch.Status}

	// 4. Hors limites : creer une alerte et mettre le lot a jour.
	if reading.OutOfRange {
		alert := model.Alert{
			DocType:      "alert",
			AlertID:      model.NewID(ctx, "AL-"),
			BatchID:      batch.BatchID,
			AlertType:    model.AlertTemperatureExcursion,
			ReadingID:    reading.ReadingID,
			TemperatureC: reading.TemperatureC,
			AllowedMinC:  batch.StorageMinC,
			AllowedMaxC:  batch.StorageMaxC,
			Timestamp:    now,
			TxID:         txID,
		}
		if err := model.Put(ctx, alert, model.KeyAlert, batch.BatchID, alert.AlertID); err != nil {
			return "", err
		}

		batch.AddExcursion(MaxExcursions)
		if err := model.SaveBatch(ctx, batch); err != nil {
			return "", err
		}
		if err := model.Emit(ctx, "TemperatureAlert", alert); err != nil {
			return "", err
		}
		result.Alert = &alert
		result.BatchStatus = batch.Status
	}
	return model.ToJSON(result)
}

// GetTemperatureReadings renvoie les mesures d'un lot, de la plus ancienne a la plus recente.
func (c *PharmaContract) GetTemperatureReadings(ctx contractapi.TransactionContextInterface, batchID string) (string, error) {
	if _, err := model.GetBatch(ctx, batchID); err != nil {
		return "", err
	}
	readings, err := model.List[model.TemperatureReading](ctx, model.KeyTemperature, batchID)
	if err != nil {
		return "", err
	}
	sort.SliceStable(readings, func(i, j int) bool { return readings[i].MeasuredAt < readings[j].MeasuredAt })
	return model.ToJSON(readings)
}

// GetAlerts renvoie les alertes, la plus recente d'abord. batchID vide = tous les lots.
func (c *PharmaContract) GetAlerts(ctx contractapi.TransactionContextInterface, batchID string) (string, error) {
	alerts, err := model.List[model.Alert](ctx, model.KeyAlert, batchID)
	if err != nil {
		return "", err
	}
	sort.SliceStable(alerts, func(i, j int) bool { return alerts[i].Timestamp > alerts[j].Timestamp })
	return model.ToJSON(alerts)
}

// ---------- Regles pures (faciles a tester, sans blockchain) ----------

// isOutOfRange : les limites elles-memes sont acceptees (2.0 et 8.0 sont OK).
func isOutOfRange(temp, min, max float64) bool {
	return temp < min || temp > max
}

func parseTemperatureInput(raw string) (*temperatureInput, error) {
	var in temperatureInput
	if err := json.Unmarshal([]byte(raw), &in); err != nil {
		return nil, access.Fail(access.ErrValidation, "invalid JSON: %v", err)
	}
	if in.BatchID == "" || in.SensorID == "" {
		return nil, access.Fail(access.ErrValidation, "batchId and sensorId are required")
	}
	if in.TemperatureC == nil {
		return nil, access.Fail(access.ErrValidation, "temperatureC is required")
	}
	if *in.TemperatureC < -273.15 || *in.TemperatureC > 200 {
		return nil, access.Fail(access.ErrValidation, "temperatureC is not a realistic value")
	}
	if in.HumidityPct != nil && (*in.HumidityPct < 0 || *in.HumidityPct > 100) {
		return nil, access.Fail(access.ErrValidation, "humidityPct must be between 0 and 100")
	}
	t, err := time.Parse(time.RFC3339, in.MeasuredAt)
	if err != nil {
		return nil, access.Fail(access.ErrValidation, "measuredAt must be an ISO 8601 date")
	}
	in.MeasuredAt = t.UTC().Format(model.TimeFormat)
	return &in, nil
}

// checkCanRecord : seuls un capteur ou l'organisation qui detient le lot peuvent
// envoyer une mesure.
func checkCanRecord(ctx contractapi.TransactionContextInterface, batch *model.Batch) error {
	caller, err := access.GetCaller(ctx)
	if err != nil {
		return err
	}
	if caller.Role == access.RoleSensor || caller.IsOrgUser(batch.CurrentOwnerOrg) {
		return nil
	}
	return access.Fail(access.ErrForbidden, "%s does not hold batch %s", caller.Org, batch.BatchID)
}
