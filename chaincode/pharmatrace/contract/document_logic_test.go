package contract

import (
	"strings"
	"testing"
	"time"
)

const (
	goodSHA = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
	goodCID = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"
)

func validInput() string {
	return `{"batchId":"BATCH-2026-0001","documentType":"CERTIFICATE_OF_ANALYSIS","filename":"coa-lot-a4821.pdf",
	"mimeType":"application/pdf","sizeBytes":182340,"cid":"` + goodCID + `","sha256":"` + goodSHA + `"}`
}

func TestParseAddDocumentInputAccepts(t *testing.T) {
	in, err := parseAddDocumentInput(validInput())
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if in.BatchID != "BATCH-2026-0001" || in.SizeBytes != 182340 || in.SHA256 != goodSHA {
		t.Fatalf("wrong parse: %+v", in)
	}
}

func TestParseAddDocumentInputNormalisesHash(t *testing.T) {
	json := strings.Replace(validInput(), goodSHA, strings.ToUpper(goodSHA), 1)
	in, err := parseAddDocumentInput(json)
	if err != nil || in.SHA256 != goodSHA {
		t.Fatalf("hash not lower-cased: %v %+v", err, in)
	}
}

func TestParseAddDocumentInputRejects(t *testing.T) {
	cases := map[string]string{
		"not json":          `{`,
		"no batch":          strings.Replace(validInput(), `"BATCH-2026-0001"`, `""`, 1),
		"bad batch chars":   strings.Replace(validInput(), "BATCH-2026-0001", "BATCH/../1", 1),
		"unknown type":      strings.Replace(validInput(), "CERTIFICATE_OF_ANALYSIS", "MEMO", 1),
		"no filename":       strings.Replace(validInput(), "coa-lot-a4821.pdf", "  ", 1),
		"no mime":           strings.Replace(validInput(), "application/pdf", "", 1),
		"zero size":         strings.Replace(validInput(), "182340", "0", 1),
		"negative size":     strings.Replace(validInput(), "182340", "-5", 1),
		"short hash":        strings.Replace(validInput(), goodSHA, goodSHA[:63], 1),
		"non-hex hash":      strings.Replace(validInput(), goodSHA, strings.Repeat("z", 64), 1),
		"empty cid":         strings.Replace(validInput(), goodCID, "", 1),
		"cid with slashes":  strings.Replace(validInput(), goodCID, "../../etc/passwd", 1),
		"filename too long": strings.Replace(validInput(), "coa-lot-a4821.pdf", strings.Repeat("a", 201), 1),
	}
	for name, input := range cases {
		_, err := parseAddDocumentInput(input)
		if err == nil {
			t.Errorf("%s: expected an error", name)
			continue
		}
		if !strings.HasPrefix(err.Error(), ErrValidation+":") {
			t.Errorf("%s: error should start with %s, got %q", name, ErrValidation, err.Error())
		}
	}
}

func TestCanAddDocument(t *testing.T) {
	for msp, want := range map[string]bool{"ManufacturerMSP": true, "RegulatorMSP": true, "DistributorMSP": false, "PharmacyMSP": false, "": false} {
		if got := canAddDocument(msp); got != want {
			t.Errorf("canAddDocument(%q) = %v, want %v", msp, got, want)
		}
	}
}

func TestDocIDFromTx(t *testing.T) {
	if got := docIDFromTx("a1b2c3d4e5f6a7b8"); got != "DOC-A1B2C3D4" {
		t.Errorf("got %s", got)
	}
	if got := docIDFromTx("ab12"); got != "DOC-AB12" {
		t.Errorf("short tx id: got %s", got)
	}
}

func TestBuildDocument(t *testing.T) {
	in, _ := parseAddDocumentInput(validInput())
	at := time.Date(2026, 12, 14, 9, 10, 0, 0, time.UTC)
	d := buildDocument(in, "a1b2c3d4e5f6a7b8", "manufacturer1", "ManufacturerMSP", at)
	if d.DocType != "document" || d.DocID != "DOC-A1B2C3D4" || d.UploadedAt != "2026-12-14T09:10:00Z" || d.TxID != "a1b2c3d4e5f6a7b8" {
		t.Fatalf("wrong document: %+v", d)
	}
	if d.UploadedBy != "manufacturer1" || d.UploadedByOrg != "ManufacturerMSP" || d.CID != goodCID || d.SHA256 != goodSHA {
		t.Fatalf("wrong document: %+v", d)
	}
}
