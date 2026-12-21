package model

// Document is the on-chain record of a file stored on IPFS (Person 3).
// The file itself is off-chain; the chain keeps its CID and its SHA-256.
type Document struct {
	DocType       string `json:"docType"`
	DocID         string `json:"docId"`
	BatchID       string `json:"batchId"`
	DocumentType  string `json:"documentType"`
	Filename      string `json:"filename"`
	MimeType      string `json:"mimeType"`
	SizeBytes     int64  `json:"sizeBytes"`
	CID           string `json:"cid"`
	SHA256        string `json:"sha256"`
	UploadedBy    string `json:"uploadedBy"`
	UploadedByOrg string `json:"uploadedByOrg"`
	UploadedAt    string `json:"uploadedAt"`
	TxID          string `json:"txId"`
}

const (
	// DocKeyType is the object type of the composite key: DOC, batchId, docId.
	DocKeyType = "DOC"
	// DocDocType is the value of the docType field.
	DocDocType = "document"
)

// DocumentTypes are the allowed values of Document.DocumentType.
var DocumentTypes = []string{
	"CERTIFICATE_OF_ANALYSIS",
	"GMP_CERTIFICATE",
	"REGULATORY_APPROVAL",
	"SHIPPING_DOCUMENT",
	"OTHER",
}
