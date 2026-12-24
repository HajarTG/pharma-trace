package model

// Personne 2 : forme des mesures de temperature et des alertes.
// Les noms JSON doivent rester identiques a contracts/data-model.md.

// Types d'alerte possibles.
const (
	AlertTemperatureExcursion = "TEMPERATURE_EXCURSION"
	AlertBatchRecalled        = "BATCH_RECALLED" // creee par RecallBatch (Personne 1)
)

// TemperatureReading est une mesure envoyee par un capteur.
type TemperatureReading struct {
	DocType      string   `json:"docType"`
	ReadingID    string   `json:"readingId"`
	BatchID      string   `json:"batchId"`
	SensorID     string   `json:"sensorId"`
	TemperatureC float64  `json:"temperatureC"`
	HumidityPct  *float64 `json:"humidityPct,omitempty"` // pointeur = champ facultatif
	MeasuredAt   string   `json:"measuredAt"`            // heure donnee par le capteur
	Location     string   `json:"location"`
	OutOfRange   bool     `json:"outOfRange"`
	RecordedAt   string   `json:"recordedAt"` // heure de la transaction blockchain
	TxID         string   `json:"txId"`
}

// Alert signale un probleme sur un lot.
type Alert struct {
	DocType      string  `json:"docType"`
	AlertID      string  `json:"alertId"`
	BatchID      string  `json:"batchId"`
	AlertType    string  `json:"alertType"`
	ReadingID    string  `json:"readingId"`
	TemperatureC float64 `json:"temperatureC"`
	AllowedMinC  float64 `json:"allowedMinC"`
	AllowedMaxC  float64 `json:"allowedMaxC"`
	Reason       string  `json:"reason"`
	Timestamp    string  `json:"timestamp"`
	TxID         string  `json:"txId"`
}
