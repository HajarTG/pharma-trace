package contract

// Outils de test : une fausse blockchain en memoire (aucun reseau necessaire).
// Lancer : go test ./...

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/hyperledger/fabric-chaincode-go/v2/pkg/cid"
	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"github.com/hyperledger/fabric-protos-go-apiv2/ledger/queryresult"
	"google.golang.org/protobuf/types/known/timestamppb"

	"pharmatrace/model"
)

// ---------- Fausse blockchain ----------

type fakeStub struct {
	shim.ChaincodeStubInterface
	state   map[string][]byte
	history map[string][]*queryresult.KeyModification
	tx      int
	event   string
}

func (s *fakeStub) GetTxID() string { return fmt.Sprintf("%08xffff", s.tx) }
func (s *fakeStub) now() *timestamppb.Timestamp {
	return timestamppb.New(time.Date(2026, 12, 14, 9, s.tx, 0, 0, time.UTC))
}
func (s *fakeStub) GetTxTimestamp() (*timestamppb.Timestamp, error) { return s.now(), nil }
func (s *fakeStub) CreateCompositeKey(t string, a []string) (string, error) {
	return shim.CreateCompositeKey(t, a)
}
func (s *fakeStub) GetState(k string) ([]byte, error) { return s.state[k], nil }
func (s *fakeStub) SetEvent(name string, _ []byte) error {
	s.event = name
	return nil
}
func (s *fakeStub) PutState(k string, v []byte) error {
	s.state[k] = v
	// Comme Fabric : la version la plus recente en premier.
	s.history[k] = append([]*queryresult.KeyModification{{TxId: s.GetTxID(), Value: v, Timestamp: s.now()}}, s.history[k]...)
	return nil
}
func (s *fakeStub) GetStateByPartialCompositeKey(t string, a []string) (shim.StateQueryIteratorInterface, error) {
	prefix, _ := shim.CreateCompositeKey(t, a)
	keys := []string{}
	for k := range s.state {
		if strings.HasPrefix(k, prefix) {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	it := &fakeIterator{}
	for _, k := range keys {
		it.items = append(it.items, &queryresult.KV{Key: k, Value: s.state[k]})
	}
	return it, nil
}
func (s *fakeStub) GetHistoryForKey(k string) (shim.HistoryQueryIteratorInterface, error) {
	return &fakeHistory{items: s.history[k]}, nil
}

func (s *fakeStub) GetQueryResult(query string) (shim.StateQueryIteratorInterface, error) {
	var q struct{ Selector map[string]any }
	if err := json.Unmarshal([]byte(query), &q); err != nil {
		return nil, err
	}
	it := &fakeIterator{}
	for k, v := range s.state {
		var doc map[string]any
		_ = json.Unmarshal(v, &doc)
		match := true
		for field, want := range q.Selector {
			match = match && doc[field] == want
		}
		if match {
			it.items = append(it.items, &queryresult.KV{Key: k, Value: v})
		}
	}
	return it, nil
}

type fakeIterator struct{ items []*queryresult.KV }

func (i *fakeIterator) HasNext() bool { return len(i.items) > 0 }
func (i *fakeIterator) Close() error  { return nil }
func (i *fakeIterator) Next() (*queryresult.KV, error) {
	x := i.items[0]
	i.items = i.items[1:]
	return x, nil
}

type fakeHistory struct {
	items []*queryresult.KeyModification
}

func (i *fakeHistory) HasNext() bool { return len(i.items) > 0 }
func (i *fakeHistory) Close() error  { return nil }
func (i *fakeHistory) Next() (*queryresult.KeyModification, error) {
	x := i.items[0]
	i.items = i.items[1:]
	return x, nil
}

type fakeIdentity struct {
	cid.ClientIdentity
	org, role string
}

func (i *fakeIdentity) GetMSPID() (string, error) { return i.org, nil }
func (i *fakeIdentity) GetAttributeValue(name string) (string, bool, error) {
	if name == "hf.EnrollmentID" {
		return i.role + "1", true, nil
	}
	return i.role, i.role != "", nil
}

type world struct {
	t    *testing.T
	stub *fakeStub
	ctx  *contractapi.TransactionContext
	c    *PharmaContract
}

// newWorld prepare une blockchain avec un lot (2 a 8 C) au distributeur.
func newWorld(t *testing.T) *world {
	w := &world{t: t, c: &PharmaContract{}, ctx: &contractapi.TransactionContext{},
		stub: &fakeStub{state: map[string][]byte{}, history: map[string][]*queryresult.KeyModification{}}}
	w.ctx.SetStub(w.stub)
	w.as("ManufacturerMSP", "sensor")
	w.saveBatch("CREATED")
	w.saveBatch("CERTIFIED")
	w.saveBatch("IN_STOCK")
	return w
}

func (w *world) as(org, role string) {
	w.ctx.SetClientIdentity(&fakeIdentity{org: org, role: role})
}
func (w *world) put(objectType string, attributes []string, value any) {
	w.stub.tx++
	if err := model.Put(w.ctx, value, objectType, attributes...); err != nil {
		w.t.Fatal(err)
	}
}
func (w *world) saveBatch(status string) {
	w.put("BATCH", []string{"BATCH-2026-0001"}, model.Batch{
		DocType: "batch", BatchID: "BATCH-2026-0001", StorageMinC: 2, StorageMaxC: 8, Status: status,
		CurrentOwnerOrg: "DistributorMSP", ManufacturerOrg: "ManufacturerMSP", CreatedBy: "manufacturer1",
	})
}
func (w *world) record(temp float64, at string) (recordResult, error) {
	w.stub.tx++
	out, err := w.c.RecordTemperature(w.ctx, fmt.Sprintf(
		`{"batchId":"BATCH-2026-0001","sensorId":"SENSOR-01","temperatureC":%v,"measuredAt":%q}`, temp, at))
	var r recordResult
	if err == nil {
		if e := json.Unmarshal([]byte(out), &r); e != nil {
			w.t.Fatal(e)
		}
	}
	return r, err
}

func wantCode(t *testing.T, err error, code string) {
	t.Helper()
	if err == nil || !strings.HasPrefix(err.Error(), code) {
		t.Fatalf("attendu %s, obtenu %v", code, err)
	}
}
