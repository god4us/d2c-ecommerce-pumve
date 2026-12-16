package response

import (
	"encoding/json"
	"net/http"
)

type PaginationMeta struct {
	Page       int `json:"page"`
	Limit      int `json:"limit"`
	TotalItems int `json:"totalItems"`
	TotalPages int `json:"totalPages"`
}

type Envelope struct {
	Success bool              `json:"success"`
	Message string            `json:"message"`
	Data    any               `json:"data"`
	Errors  map[string]string `json:"errors"`
	Meta    *PaginationMeta   `json:"meta,omitempty"`
}

func JSON(w http.ResponseWriter, status int, payload Envelope) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func Success(w http.ResponseWriter, status int, message string, data any) {
	JSON(w, status, Envelope{
		Success: true,
		Message: message,
		Data:    data,
		Errors:  nil,
	})
}

func SuccessPaginated(w http.ResponseWriter, message string, data any, meta PaginationMeta) {
	JSON(w, http.StatusOK, Envelope{
		Success: true,
		Message: message,
		Data:    data,
		Errors:  nil,
		Meta:    &meta,
	})
}

func Error(w http.ResponseWriter, status int, message string, errorCode string, fieldErrors map[string]string) {
	var data any
	if errorCode != "" {
		data = map[string]string{"errorCode": errorCode}
	}
	JSON(w, status, Envelope{
		Success: false,
		Message: message,
		Data:    data,
		Errors:  fieldErrors,
	})
}

func ErrorWithData(w http.ResponseWriter, status int, message string, data any, fieldErrors map[string]string) {
	JSON(w, status, Envelope{
		Success: false,
		Message: message,
		Data:    data,
		Errors:  fieldErrors,
	})
}
