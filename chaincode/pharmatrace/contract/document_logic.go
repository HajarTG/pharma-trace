package contract

// Pure logic of the document functions (no Fabric imports), so it can be unit-tested without a network.

import (
	"encoding/json"
	"regexp"
	"strings"
	"time"

	"pharmatrace/model"
)

// AddDocumentInput is what the API sends to AddDocument. docId, uploader and time are set by the chaincode.
type AddDocumentInput struct {
	BatchID      string `json:"batchId"`
	DocumentType string `json:"documentType"`
	Filename     string `json:"filename"`
	MimeType     string `json:"mimeType"`
	SizeBytes    int64  `json:"sizeBytes"`
	CID          string `json:"cid"`
	SHA256       string `json:"sha256"`
}

var (
	sha256Pattern = regexp.MustCompile(`^[0-9a-f]{64}$`)
	cidPattern    = regexp.MustCompile(`^[A-Za-z0-9]{10,128}$`)
	batchPattern  = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
)

// Organizations allowed to add documents (data-model.md: Manufacturer, Regulator).
var documentWriters = map[string]bool{"ManufacturerMSP": true, "RegulatorMSP": true}

func canAddDocument(mspID string) bool { return documentWriters[mspID] }

func parseAddDocumentInput(documentJSON string) (*AddDocumentInput, error) {
	var in AddDocumentInput
	if err := json.Unmarshal([]byte(documentJSON), &in); err != nil {
		return nil, codedError(ErrValidation, "document is not valid JSON")
	}
	in.SHA256 = strings.ToLower(strings.TrimSpace(in.SHA256))
	in.Filename = strings.TrimSpace(in.Filename)

	switch {
	case !batchPattern.MatchString(in.BatchID):
		return nil, codedError(ErrValidation, "batchId is missing or malformed")
	case !validDocumentType(in.DocumentType):
		return nil, codedError(ErrValidation, "documentType must be one of %s", strings.Join(model.DocumentTypes, ", "))
	case in.Filename == "" || len(in.Filename) > 200:
		return nil, codedError(ErrValidation, "filename is required (200 characters at most)")
	case strings.TrimSpace(in.MimeType) == "":
		return nil, codedError(ErrValidation, "mimeType is required")
	case in.SizeBytes <= 0:
		return nil, codedError(ErrValidation, "sizeBytes must be greater than 0")
	case !cidPattern.MatchString(in.CID):
		return nil, codedError(ErrValidation, "cid is missing or malformed")
	case !sha256Pattern.MatchString(in.SHA256):
		return nil, codedError(ErrValidation, "sha256 must be 64 hexadecimal characters")
	}
	return &in, nil
}

func validDocumentType(t string) bool {
	for _, allowed := range model.DocumentTypes {
		if t == allowed {
			return true
		}
	}
	return false
}

// docIDFromTx makes the ID from the transaction ID, not from a counter: a shared counter would make concurrent
// transactions conflict (MVCC_READ_CONFLICT).
func docIDFromTx(txID string) string {
	id := strings.ToUpper(strings.ReplaceAll(txID, "-", ""))
	if len(id) > 8 {
		id = id[:8]
	}
	return "DOC-" + id
}

func formatTime(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05Z") }

func buildDocument(in *AddDocumentInput, txID, uploadedBy, uploadedByOrg string, at time.Time) *model.Document {
	return &model.Document{
		DocType:       model.DocDocType,
		DocID:         docIDFromTx(txID),
		BatchID:       in.BatchID,
		DocumentType:  in.DocumentType,
		Filename:      in.Filename,
		MimeType:      in.MimeType,
		SizeBytes:     in.SizeBytes,
		CID:           in.CID,
		SHA256:        in.SHA256,
		UploadedBy:    uploadedBy,
		UploadedByOrg: uploadedByOrg,
		UploadedAt:    formatTime(at),
		TxID:          txID,
	}
}
