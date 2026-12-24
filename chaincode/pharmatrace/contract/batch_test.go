package contract

import (
	"encoding/json"
	"strings"
	"testing"

	"pharmatrace/model"
)

const newBatchJSON = `{"batchId":"BATCH-2026-0009","gtin":"03400930000001","drugName":"Insulin","lotNumber":"LOT-9",
	"quantity":100,"manufactureDate":"2026-11-20","expiryDate":"2028-11-19","storageMinC":2,"storageMaxC":8,"status":"CERTIFIED"}`

func (w *world) asOrg(name string) {
	w.as(strings.ToUpper(name[:1])+name[1:]+"MSP", name)
}

// tx lance une fonction dans une nouvelle transaction et decode le lot renvoye.
func (w *world) tx(call func() (string, error)) (*model.Batch, error) {
	w.stub.tx++
	out, err := call()
	if err != nil {
		return nil, err
	}
	var b model.Batch
	if err := json.Unmarshal([]byte(out), &b); err != nil {
		w.t.Fatal(err)
	}
	return &b, nil
}

func (w *world) must(wantStatus string, call func() (string, error)) *model.Batch {
	w.t.Helper()
	b, err := w.tx(call)
	if err != nil {
		w.t.Fatal(err)
	}
	if b.Status != wantStatus {
		w.t.Fatalf("statut %s, attendu %s", b.Status, wantStatus)
	}
	return b
}

func (w *world) refuse(code string, call func() (string, error)) {
	w.t.Helper()
	_, err := w.tx(call)
	wantCode(w.t, err, code)
}

func TestFullLifecycle(t *testing.T) {
	const id = "BATCH-2026-0009"
	w := newWorld(t)
	create := func() (string, error) { return w.c.CreateBatch(w.ctx, newBatchJSON) }
	certify := func() (string, error) { return w.c.CertifyBatch(w.ctx, id) }
	shipTo := func(org string) func() (string, error) {
		return func() (string, error) { return w.c.ShipBatch(w.ctx, id, org, "quai", "camion 12") }
	}
	receive := func() (string, error) { return w.c.ReceiveBatch(w.ctx, id, "depot", "") }

	// Creation : seulement un utilisateur du fabricant, pas un capteur du fabricant.
	w.asOrg("distributor")
	w.refuse("ERR_FORBIDDEN", create)
	w.as("ManufacturerMSP", "sensor")
	w.refuse("ERR_FORBIDDEN", create)
	w.asOrg("manufacturer")
	b := w.must("CREATED", create) // le "status" envoye par l'appelant est ignore
	if b.CreatedBy != "manufacturer1" || b.CurrentOwnerOrg != "ManufacturerMSP" {
		t.Fatalf("lot incorrect : %+v", b)
	}
	w.refuse("ERR_ALREADY_EXISTS", create)
	w.refuse("ERR_INVALID_STATE", shipTo("DistributorMSP")) // pas encore certifie

	// Certification : regulateur + au moins un document. (Scenario 5 : pharmacie refusee.)
	w.asOrg("pharmacy")
	w.refuse("ERR_FORBIDDEN", certify)
	w.asOrg("regulator")
	w.refuse("ERR_INVALID_STATE", certify)
	w.put("DOC", []string{id, "DOC-1"}, map[string]any{"docId": "DOC-1"})
	if b = w.must("CERTIFIED", certify); b.CertifiedAt == "" {
		t.Fatal("certifiedAt manquant")
	}
	w.refuse("ERR_INVALID_STATE", certify)

	// Fabricant -> distributeur -> pharmacie.
	w.asOrg("distributor")
	w.refuse("ERR_FORBIDDEN", shipTo("PharmacyMSP")) // ne detient pas encore le lot
	w.asOrg("manufacturer")
	w.refuse("ERR_VALIDATION", shipTo("RegulatorMSP"))
	w.refuse("ERR_VALIDATION", shipTo("ManufacturerMSP"))
	w.must("IN_TRANSIT", shipTo("DistributorMSP"))
	w.asOrg("distributor")
	w.must("IN_STOCK", receive)
	w.refuse("ERR_INVALID_STATE", receive)
	w.must("IN_TRANSIT", shipTo("PharmacyMSP"))
	w.refuse("ERR_FORBIDDEN", receive) // scenario 5 : le lot est adresse a la pharmacie
	w.asOrg("pharmacy")
	b = w.must("IN_STOCK", receive)
	if b.CurrentOwnerOrg != "PharmacyMSP" || b.PendingRecipientOrg != "" {
		t.Fatalf("detenteur incorrect : %+v", b)
	}

	transfers, _ := model.List[model.TransferEvent](w.ctx, model.KeyTransfer, id)
	if len(transfers) != 4 || transfers[1].FromOrg != "ManufacturerMSP" || transfers[1].ToOrg != "DistributorMSP" {
		t.Fatalf("transferts incorrects : %+v", transfers)
	}
}

func TestCompromisedBatchCannotMove(t *testing.T) {
	w := newWorld(t)
	if _, err := w.record(11.2, "2026-12-14T10:00:00Z"); err != nil {
		t.Fatal(err)
	}
	w.asOrg("distributor")
	w.refuse("ERR_INVALID_STATE", func() (string, error) {
		return w.c.ShipBatch(w.ctx, "BATCH-2026-0001", "PharmacyMSP", "", "")
	})
}

func TestRecall(t *testing.T) {
	w := newWorld(t)
	recall := func(reason string) func() (string, error) {
		return func() (string, error) { return w.c.RecallBatch(w.ctx, "BATCH-2026-0001", reason) }
	}
	w.asOrg("manufacturer")
	w.refuse("ERR_FORBIDDEN", recall("defaut"))
	w.asOrg("regulator")
	w.refuse("ERR_VALIDATION", recall("  "))
	w.must("RECALLED", recall("defaut"))
	w.refuse("ERR_INVALID_STATE", recall("encore"))
	alerts, _ := model.List[model.Alert](w.ctx, model.KeyAlert, "BATCH-2026-0001")
	if len(alerts) != 1 || alerts[0].AlertType != "BATCH_RECALLED" || alerts[0].Reason != "defaut" {
		t.Fatalf("alerte incorrecte : %+v", alerts)
	}
}

func TestCreateRejectsBadInput(t *testing.T) {
	w := newWorld(t)
	w.asOrg("manufacturer")
	for _, change := range [][2]string{
		{`"BATCH-2026-0009"`, `"LOT 9"`},
		{`"03400930000001"`, `"abc"`},
		{`"Insulin"`, `" "`},
		{`100`, `0`},
		{`"2028-11-19"`, `"2026-11-19"`},
		{`"2028-11-19"`, `"bientot"`},
		{`"storageMinC":2,`, ``},
		{`"storageMinC":2`, `"storageMinC":9`},
	} {
		w.refuse("ERR_VALIDATION", func() (string, error) {
			return w.c.CreateBatch(w.ctx, strings.Replace(newBatchJSON, change[0], change[1], 1))
		})
	}
}

func TestQueryBatches(t *testing.T) {
	w := newWorld(t)
	w.asOrg("manufacturer")
	w.must("CREATED", func() (string, error) { return w.c.CreateBatch(w.ctx, newBatchJSON) })
	for filter, want := range map[string][2]int{ // total, nombre renvoye
		``:                                   {2, 2},
		`{"status":"CREATED"}`:               {1, 1},
		`{"ownerOrg":"DistributorMSP"}`:      {1, 1},
		`{"q":"insu"}`:                       {1, 1},
		`{"q":"batch-2026"}`:                 {2, 2},
		`{"limit":1}`:                        {2, 1},
		`{"limit":1,"offset":5}`:             {2, 0},
		`{"status":"CREATED","q":"aspirin"}`: {0, 0},
	} {
		out, err := w.c.QueryBatches(w.ctx, filter)
		if err != nil {
			t.Fatal(err)
		}
		var page batchPage
		if err := json.Unmarshal([]byte(out), &page); err != nil {
			t.Fatal(err)
		}
		if page.Total != want[0] || len(page.Items) != want[1] {
			t.Errorf("%s : total %d, %d lots ; attendu %v", filter, page.Total, len(page.Items), want)
		}
	}
	_, err := w.c.QueryBatches(w.ctx, `{"limit":1000}`)
	wantCode(t, err, "ERR_VALIDATION")
}
