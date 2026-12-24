package contract

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

	"pharmatrace/model"
)

// ---------- Tests ----------

func TestIsOutOfRange(t *testing.T) {
	cases := map[float64]bool{1.9: true, 2: false, 5: false, 8: false, 8.01: true, 11.2: true, -4: true}
	for temp, want := range cases {
		if got := isOutOfRange(temp, 2, 8); got != want {
			t.Errorf("isOutOfRange(%v) = %v, attendu %v", temp, got, want)
		}
	}
}

func TestNormalReadingKeepsBatchOK(t *testing.T) {
	w := newWorld(t)
	r, err := w.record(5, "2026-12-14T10:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if r.Alert != nil || r.Reading.OutOfRange || r.BatchStatus != "IN_STOCK" || w.stub.event != "" {
		t.Fatalf("mesure normale mal traitee : %+v", r)
	}
}

func TestExcursionCompromisesBatch(t *testing.T) {
	w := newWorld(t)
	r, err := w.record(11.2, "2026-12-14T10:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if r.Alert == nil || r.Alert.ReadingID != r.Reading.ReadingID || r.BatchStatus != "COMPROMISED" {
		t.Fatalf("alerte attendue : %+v", r)
	}
	if w.stub.event != "TemperatureAlert" {
		t.Fatal("evenement TemperatureAlert attendu")
	}
	batch, _ := model.GetBatch(w.ctx, "BATCH-2026-0001")
	if batch.Status != "COMPROMISED" || batch.ExcursionCount != 1 {
		t.Fatalf("lot non mis a jour : %+v", batch)
	}
}

func TestWhoCanRecord(t *testing.T) {
	w := newWorld(t)
	w.as("DistributorMSP", "distributor") // detient le lot
	if _, err := w.record(5, "2026-12-14T10:00:00Z"); err != nil {
		t.Fatal(err)
	}
	w.as("PharmacyMSP", "pharmacy") // ne le detient pas
	_, err := w.record(5, "2026-12-14T10:00:00Z")
	wantCode(t, err, "ERR_FORBIDDEN")
}

func TestRejectedInputs(t *testing.T) {
	w := newWorld(t)
	for _, raw := range []string{
		`pas du json`,
		`{"batchId":"BATCH-2026-0001","sensorId":"S","measuredAt":"2026-12-14T10:00:00Z"}`,
		`{"batchId":"BATCH-2026-0001","sensorId":"S","temperatureC":5,"measuredAt":"hier"}`,
		`{"batchId":"BATCH-2026-0001","sensorId":"S","temperatureC":5,"humidityPct":120,"measuredAt":"2026-12-14T10:00:00Z"}`,
	} {
		_, err := w.c.RecordTemperature(w.ctx, raw)
		wantCode(t, err, "ERR_VALIDATION")
	}
	_, err := w.c.RecordTemperature(w.ctx, `{"batchId":"BATCH-2026-9999","sensorId":"S","temperatureC":5,"measuredAt":"2026-12-14T10:00:00Z"}`)
	wantCode(t, err, "ERR_NOT_FOUND")

	w.saveBatch("RECALLED")
	_, err = w.record(5, "2026-12-14T10:00:00Z")
	wantCode(t, err, "ERR_INVALID_STATE")
}

func TestReadingsSortedAndAlerts(t *testing.T) {
	w := newWorld(t)
	empty, err := w.c.GetTemperatureReadings(w.ctx, "BATCH-2026-0001")
	if err != nil || empty != "[]" {
		t.Fatalf("attendu [], obtenu %s %v", empty, err)
	}
	// La deuxieme mesure est plus ancienne, avec un autre fuseau horaire (= 09:00 UTC).
	for temp, at := range map[float64]string{5: "2026-12-14T10:00:00Z", 12: "2026-12-14T10:00:00+01:00"} {
		if _, err := w.record(temp, at); err != nil {
			t.Fatal(err)
		}
	}
	out, _ := w.c.GetTemperatureReadings(w.ctx, "BATCH-2026-0001")
	var readings []model.TemperatureReading
	if err := json.Unmarshal([]byte(out), &readings); err != nil {
		t.Fatal(err)
	}
	if len(readings) != 2 || readings[0].TemperatureC != 12 || readings[0].MeasuredAt != "2026-12-14T09:00:00Z" {
		t.Fatalf("mauvais tri : %s", out)
	}
	for id, want := range map[string]int{"": 1, "BATCH-2026-0001": 1, "BATCH-2026-0002": 0} {
		out, err := w.c.GetAlerts(w.ctx, id)
		var alerts []model.Alert
		if err != nil || json.Unmarshal([]byte(out), &alerts) != nil || len(alerts) != want {
			t.Fatalf("GetAlerts(%q) : %s %v", id, out, err)
		}
	}
}

func TestHistoryOrder(t *testing.T) {
	w := newWorld(t)
	w.put("DOC", []string{"BATCH-2026-0001", "DOC-1"}, map[string]any{"docId": "DOC-1", "uploadedAt": "2026-12-14T09:01:30Z"})
	w.put("TRANSFER", []string{"BATCH-2026-0001", "2026-12-14T09:02:30Z", "TE-1"},
		map[string]any{"type": "SHIPPED", "fromOrg": "ManufacturerMSP", "toOrg": "DistributorMSP", "timestamp": "2026-12-14T09:02:30Z"})
	w.put("TRANSFER", []string{"BATCH-2026-0001", "2026-12-14T09:02:45Z", "TE-2"},
		map[string]any{"type": "RECEIVED", "fromOrg": "ManufacturerMSP", "toOrg": "DistributorMSP", "timestamp": "2026-12-14T09:02:45Z"})
	if _, err := w.record(11.2, "2026-12-14T08:00:00Z"); err != nil {
		t.Fatal(err)
	}
	w.put("ALERT", []string{"BATCH-2026-0001", "AL-R"}, model.Alert{AlertType: model.AlertBatchRecalled, Reason: "defaut", Timestamp: "2026-12-14T09:30:00Z"})
	w.saveBatch("RECALLED")

	out, err := w.c.GetBatchHistory(w.ctx, "BATCH-2026-0001")
	if err != nil {
		t.Fatal(err)
	}
	var h batchHistory
	if err := json.Unmarshal([]byte(out), &h); err != nil {
		t.Fatal(err)
	}
	got := []string{}
	for _, e := range h.Events {
		got = append(got, e.Type)
	}
	want := "BATCH_CREATED DOCUMENT_ADDED BATCH_CERTIFIED BATCH_SHIPPED BATCH_RECEIVED TEMPERATURE_READING TEMPERATURE_ALERT BATCH_RECALLED"
	if strings.Join(got, " ") != want {
		t.Fatalf("ordre obtenu :\n%v\nattendu :\n%v", got, want)
	}
	last := h.Events[len(h.Events)-1]
	if last.Data["reason"] != "defaut" || h.Events[4].Org != "DistributorMSP" {
		t.Fatalf("details manquants : %+v", last)
	}
}

// Verifie que la librairie Fabric accepte nos fonctions (types des parametres, etc.).
func TestContractIsValid(t *testing.T) {
	if _, err := contractapi.NewChaincode(&PharmaContract{}); err != nil {
		t.Fatal(err)
	}
}
