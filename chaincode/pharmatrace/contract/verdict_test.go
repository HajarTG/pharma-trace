package contract

import (
	"reflect"
	"sort"
	"testing"
	"time"
)

var now = time.Date(2026, 12, 14, 13, 0, 0, 0, time.UTC)

func ship(from, to string) transferEventView {
	return transferEventView{Type: "SHIPPED", FromOrg: from, ToOrg: to}
}
func recv(from, to string) transferEventView {
	return transferEventView{Type: "RECEIVED", FromOrg: from, ToOrg: to}
}

// A batch that went manufacturer -> distributor -> pharmacy and is now in stock at the pharmacy (scenario 1).
func healthy() (*batchView, []transferEventView) {
	b := &batchView{
		BatchID: "BATCH-2026-0001", ManufacturerOrg: "ManufacturerMSP", Status: "IN_STOCK",
		CurrentOwnerOrg: "PharmacyMSP", ExpiryDate: "2028-11-19", CertifiedAt: "2026-12-14T09:30:00Z",
	}
	return b, []transferEventView{
		ship("ManufacturerMSP", "DistributorMSP"), recv("ManufacturerMSP", "DistributorMSP"),
		ship("DistributorMSP", "PharmacyMSP"), recv("DistributorMSP", "PharmacyMSP"),
	}
}

func sorted(s []string) []string { c := append([]string{}, s...); sort.Strings(c); return c }

func TestVerdictAuthentic(t *testing.T) {
	b, ev := healthy()
	r := computeVerdict(b.BatchID, b, ev, 2, now)
	if r.Verdict != VerdictAuthentic || len(r.Reasons) != 0 {
		t.Fatalf("got %s %v", r.Verdict, r.Reasons)
	}
	if !r.Summary.Certified || r.Summary.Expired || r.Summary.DocumentsTotal != 2 || r.Summary.Status != "IN_STOCK" || r.Summary.CurrentOwnerOrg != "PharmacyMSP" {
		t.Fatalf("bad summary: %+v", r.Summary)
	}
	if r.CheckedAt != "2026-12-14T13:00:00Z" {
		t.Fatalf("bad checkedAt %s", r.CheckedAt)
	}
}

func TestVerdictNotFound(t *testing.T) {
	r := computeVerdict("BATCH-2026-9999", nil, nil, 0, now)
	if r.Verdict != VerdictNotFound || r.Reasons == nil || len(r.Reasons) != 0 {
		t.Fatalf("got %+v", r) // Reasons must be [] not null in the JSON
	}
}

func TestVerdictRecalledAndCompromised(t *testing.T) {
	b, ev := healthy()
	b.Status = "RECALLED"
	if r := computeVerdict(b.BatchID, b, ev, 1, now); r.Verdict != VerdictRecalled || !reflect.DeepEqual(r.Reasons, []string{ReasonRecalled}) {
		t.Fatalf("recalled: %+v", r)
	}
	b.Status = "COMPROMISED"
	b.ExcursionCount = 1
	r := computeVerdict(b.BatchID, b, ev, 1, now)
	if r.Verdict != VerdictCompromised || !reflect.DeepEqual(r.Reasons, []string{ReasonTemperatureExcursion}) || r.Summary.ExcursionCount != 1 {
		t.Fatalf("compromised: %+v", r)
	}
}

func TestPriorityRecalledBeatsEverything(t *testing.T) {
	b, ev := healthy()
	b.Status = "RECALLED"
	b.ExpiryDate = "2020-01-01"
	b.CurrentOwnerOrg = "SomeoneElseMSP" // broken custody too
	r := computeVerdict(b.BatchID, b, ev, 1, now)
	if r.Verdict != VerdictRecalled {
		t.Fatalf("got %s", r.Verdict)
	}
	if !reflect.DeepEqual(sorted(r.Reasons), sorted([]string{ReasonRecalled, ReasonExpired, ReasonCustodyInconsistent})) {
		t.Fatalf("reasons: %v", r.Reasons)
	}
}

func TestFinalStatusWithoutCertifiedAtDoesNotClaimNotCertified(t *testing.T) {
	b := &batchView{BatchID: "B", ManufacturerOrg: "ManufacturerMSP", Status: "COMPROMISED", CurrentOwnerOrg: "ManufacturerMSP", ExpiryDate: "2028-01-01", ExcursionCount: 1}
	r := computeVerdict("B", b, nil, 1, now)
	for _, reason := range r.Reasons {
		if reason == ReasonNotCertified {
			t.Fatalf("a compromised batch must not get a doubtful NOT_CERTIFIED: %v", r.Reasons)
		}
	}
}

func TestSuspiciousNeverCertified(t *testing.T) {
	b := &batchView{BatchID: "B", ManufacturerOrg: "ManufacturerMSP", Status: "CREATED", CurrentOwnerOrg: "ManufacturerMSP", ExpiryDate: "2028-01-01"}
	r := computeVerdict("B", b, nil, 1, now)
	if r.Verdict != VerdictSuspicious || !reflect.DeepEqual(r.Reasons, []string{ReasonNotCertified}) || r.Summary.Certified {
		t.Fatalf("got %+v", r)
	}
}

func TestSuspiciousExpired(t *testing.T) {
	b, ev := healthy()
	b.ExpiryDate = "2026-12-13"
	r := computeVerdict(b.BatchID, b, ev, 1, now)
	if r.Verdict != VerdictSuspicious || !reflect.DeepEqual(r.Reasons, []string{ReasonExpired}) || !r.Summary.Expired {
		t.Fatalf("got %+v", r)
	}
}

func TestExpiryDayItselfIsStillValid(t *testing.T) {
	b, ev := healthy()
	b.ExpiryDate = "2026-12-14"
	if r := computeVerdict(b.BatchID, b, ev, 1, now); r.Verdict != VerdictAuthentic {
		t.Fatalf("expiry date itself should still be valid: %+v", r)
	}
}

func TestCustodyChecks(t *testing.T) {
	type tc struct {
		name   string
		mutate func(b *batchView, ev []transferEventView) (*batchView, []transferEventView)
		ok     bool
	}
	cases := []tc{
		{"healthy chain", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) { return b, ev }, true},
		{"owner does not match the last receive", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			b.CurrentOwnerOrg = "DistributorMSP"
			return b, ev
		}, false},
		{"received without being shipped", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			return b, append([]transferEventView{recv("ManufacturerMSP", "DistributorMSP")}, ev...)
		}, false},
		{"shipped twice in a row", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			return b, append([]transferEventView{ship("ManufacturerMSP", "DistributorMSP")}, ev...)
		}, false},
		{"first shipment not from the manufacturer", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			ev[0].FromOrg = "PharmacyMSP"
			return b, ev
		}, false},
		{"received by the wrong org", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			ev[1].ToOrg = "PharmacyMSP"
			return b, ev
		}, false},
		{"shipped to itself", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			ev[0].ToOrg = ev[0].FromOrg
			return b, ev
		}, false},
		{"unknown event type", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			ev[0].Type = "STOLEN"
			return b, ev
		}, false},
		{"in stock with no history at all", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			b.CurrentOwnerOrg = "ManufacturerMSP"
			return b, nil
		}, false},
		{"certified batch that already has transfers", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			b.Status = "CERTIFIED"
			return b, ev
		}, false},
		{"in transit, matches the last shipment", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			b.Status, b.CurrentOwnerOrg, b.PendingRecipientOrg = "IN_TRANSIT", "DistributorMSP", "PharmacyMSP"
			return b, ev[:3]
		}, true},
		{"in transit, wrong pending recipient", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			b.Status, b.CurrentOwnerOrg, b.PendingRecipientOrg = "IN_TRANSIT", "DistributorMSP", "RegulatorMSP"
			return b, ev[:3]
		}, false},
		{"marked in transit but last event is a receive", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			b.Status = "IN_TRANSIT"
			return b, ev
		}, false},
		{"newly created, no events", func(b *batchView, ev []transferEventView) (*batchView, []transferEventView) {
			b.Status, b.CurrentOwnerOrg = "CERTIFIED", "ManufacturerMSP"
			return b, nil
		}, true},
	}
	for _, c := range cases {
		b, ev := healthy()
		b, ev = c.mutate(b, ev)
		if got := custodyConsistent(b, ev); got != c.ok {
			t.Errorf("%s: custodyConsistent = %v, want %v", c.name, got, c.ok)
		}
	}
}

func TestSuspiciousCustody(t *testing.T) {
	b, ev := healthy()
	b.CurrentOwnerOrg = "RogueMSP"
	r := computeVerdict(b.BatchID, b, ev, 1, now)
	if r.Verdict != VerdictSuspicious || !reflect.DeepEqual(r.Reasons, []string{ReasonCustodyInconsistent}) {
		t.Fatalf("got %+v", r)
	}
}

func TestCertifiedFlagFromStatusAndCertifiedAt(t *testing.T) {
	for status, want := range map[string]bool{"CREATED": false, "CERTIFIED": true, "IN_TRANSIT": true, "IN_STOCK": true, "COMPROMISED": false, "RECALLED": false} {
		if got := wasCertified(&batchView{Status: status}); got != want {
			t.Errorf("wasCertified(%s) = %v, want %v", status, got, want)
		}
	}
	if !wasCertified(&batchView{Status: "RECALLED", CertifiedAt: "2026-12-14T09:30:00Z"}) {
		t.Error("a recalled batch with certifiedAt was certified")
	}
}
