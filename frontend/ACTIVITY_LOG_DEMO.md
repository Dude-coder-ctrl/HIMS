# Dashboard Activity Feed (Demo)

The Finance Director and Head of Stores dashboards show the five newest activities derived from the current in-memory inventory records. The Activity History page supports category, search, date and page filters.

The data adapter is `src/lib/inventory-service.ts`; activity mapping, role filtering, search, date filtering and pagination are in `src/lib/dashboard-activity.ts`. The dashboard and activity-history components render that feed without reading the inventory stores directly.

This remains a frontend-only demo. Activity records and role selection are held in the browser and reset when the page reloads. Role-specific filtering is only a presentation rule and does not protect records from a user who can inspect or modify the client. Production access control requires authenticated server-side authorization and persistent audit records.

The feed includes transaction, requisition, purchase request, reorder, department return, unserviceable, Board of Survey, reversal proposal and existing supplemental activity records. It does not show item creation or edits because the existing item model has no actor or event timestamp for those changes. It does not fabricate missing events.
