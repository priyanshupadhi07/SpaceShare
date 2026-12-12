# API Contract

> **Member 1 (Backend & Database Lead)**

## Authentication

### POST /auth/v1/token
Exchange OAuth code for JWT. Returns `{ access_token, refresh_token }`.

### POST /auth/v1/logout
Revoke tokens server-side.

---

## User & Profile

### GET /rest/v1/profiles
Authenticated users see self + admin users only.

### PATCH /rest/v1/profiles?id=eq.{user_id}
Update own profile. Validated via `profiles_guard()`.

---

## Listings

### POST /rest/v1/rpc/create_listing
Create a new listing.

**Headers:**
- `Authorization: Bearer <JWT>`
- `Content-Type: application/json`

**Body:**
```json
{
  "title": "Street parking near Connaught Place",
  "price_paise_per_hour": 20000,
  "currency": "INR",
  "location": {
    "type": "Point",
    "coordinates": [77.2123, 28.6123]
  },
  "description": "Covered slot with good lighting.",
  "max_duration_hours": 8,
  "connector_type_ids": []
}
```

**Returns:**
```json
{ "id": "uuid", "status": "draft" }
```

### POST /rest/v1/rpc/publish_listing
Publish a draft listing.

**Body:**
```json
{ "listing_id": "uuid" }
```

### PATCH /rest/v1/listings?id=eq.{id}
Update own listing. Status transitions validated.

---

## Booking Flow

### POST /rest/v1/rpc/create_booking_hold
Create a booking hold.

**Body:**
```json
{
  "listing_id": "uuid",
  "start_time": "2024-01-15T09:00:00Z",
  "end_time": "2024-01-15T12:00:00Z",
  "payment_method": "razorpay"
}
```

**Returns:**
```json
{
  "hold_id": "uuid",
  "amount_paise": 60000,
  "razorpay_order_id": "order_xxx",
  "status": "hold_created"
}
```

**Webhook:** `razorpay_payment_success` → `approve_booking_request`

### POST /rest/v1/rpc/approve_booking_request
Called by webhook handler after payment succeeds.

**Body:**
```json
{ "booking_id": "uuid" }
```

**Returns:**
```json
 { "id": "uuid", "status": "confirmed", "slot_allocated": true }
```

### POST /rest/v1/rpc/confirm_booking
Driver confirms arrival. Optional after payment clears.

**Body:**
```json
{ "booking_id": "uuid" }
```

### POST /rest/v1/rpc/cancel_booking
Cancel a booking.

**Body:**
```json
{ "booking_id": "uuid", "reason": "changed_mind" }
```

**Status progression:**
`hold` → `confirmed` → `completed` | `cancelled_driver` | `cancelled_host`

---

## Availability

### POST /rest/v1/rpc/set_listing_availability
Set availability for a specific window.

**Body:**
```json
{
  "listing_id": "uuid",
  "start": "2024-01-16T08:00:00Z",
  "end": "2024-01-16T12:00:00Z",
  "is_available": false
}
```

---

## Payments

### POST /webhooks/razorpay
Razorpay event webhook.

**Headers:**
- `x-razorpay-event-id: evt_xxx` (idempotency)
- `x-razorpay-signature: sha256_hmac` (verify with `RAZORPAY_WEBHOOK_SECRET`)

**Body:**
```json
{
  "event": "payment.captured",
  "payload": {
    "payment": { "id": "pay_xxx", ... }
  }
}
```

### GET /rest/v1/booking_visible?id=eq.{id}
View booking details (driver/host/admin).

---

## Favorites

### POST /rest/v1/favorites?listing_id=eq.{uuid}
Toggle favorite status.

### GET /rest/v1/favorites?driver_id=eq.{user_id}
List driver's favorites.

---

## Reviews

### POST /rest/v1/rpc/create_review
Create a review after booking completion.

**Body:**
```json
{
  "booking_id": "uuid",
  "rating": 5,
  "comment": "Great slot!"
}
```

---

## Notifications

### GET /rest/v1/notifications
Get user's notifications.

### PATCH /rest/v1/rpc/mark_notification_read
Mark as read.

---

## EV Stations

### GET /rest/v1/ev_stations?near={lat},{lon}&radius={meters}
Nearby EV stations (public data).

### POST /rest/v1/rpc/add_ev_station_connector
(Admin only) Add connector to existing station.

**Body:**
```json
{
  "station_id": "uuid",
  "connector_type": "CCS",
  "power_kw": 50
}
```

---

## Platform

### GET /rest/v1/platform_fee_view
Get current platform commission (10%).

---

## Error Codes

| Code | Meaning |
|------|---------|
| 400 | Invalid request / validation error |
| 401 | Unauthorized |
| 403 | Forbidden (RLS policy failed) |
| 404 | Not found |
| 409 | Conflict (slot already booked) |
| 422 | Unprocessable entity |
| 500 | Internal error |

---

## Money Handling

- **All amounts in `bigint` paise** (never float!)
- `paise_to_inr(bigint)` → float (for display)
- `inr_to_paise(float)` → bigint (client-side, round half-up)
- Fee calculation: `amount_paise * fee_bps / 10000`

---

## Idempotency

| Endpoint | Key |
|----------|-----|
| Razorpay webhook | `x-razorpay-event-id` header |
| Payment creation | `idempotency_key` in request body |

---

## Rate Limits

- **Default:** 100 requests/minute per user
- **Webhooks:** No limit (server-to-server)