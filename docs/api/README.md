# API

REST + JSON. Endpoint details are generated from the shared zod schemas as an OpenAPI document (served at `/api/docs` in development).

## Conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1/<module>/<resource>` e.g. `/api/v1/patients/{id}/allergies` |
| Versioning | URL version (`v1`). Breaking changes only in a new version, because hospitals update at different times |
| Auth | `Authorization: Bearer <access token>`; refresh via `POST /api/v1/auth/refresh` |
| Permissions | Each route declares a permission key, e.g. `lab.result.verify` |
| Module check | Routes of a module that is not licensed/enabled return `403 MODULE_DISABLED` |
| IDs | UUIDs in URLs; human numbers (MRN, invoice no) as search filters |
| Dates | ISO 8601 in UTC; the client converts to the facility time zone and calendar |
| Money | `{ "amountMinor": 150000, "currency": "USD" }` |
| Pagination | `?page=1&pageSize=25` → `{ data, meta: { page, pageSize, total } }` |
| Filtering/sorting | `?status=active&sort=-createdAt` |
| Language | `Accept-Language` header selects the language of messages and reference data |
| Idempotency | `Idempotency-Key` header on payments and other non-repeatable writes |
| Concurrency | `version` field on editable records; stale updates return `409 CONFLICT` |

## Error format

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message in the requested language",
    "details": [{ "field": "dateOfBirth", "code": "INVALID_DATE" }],
    "requestId": "…"
  }
}
```

Error `code` values are stable and used by the frontend for translation.

## Interoperability (later)

- `/fhir/r4/...` – HL7 FHIR R4 endpoints for external systems.
- HL7 v2 / ASTM listener for lab analyzers (separate port, LAN only).
