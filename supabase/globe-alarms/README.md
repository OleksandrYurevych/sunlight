# Light of the Sun globe reminders (v1)

Account-private, one-time reminders and alarms, without paid AI or telephony.

- Use the globe microphone, e.g. `Постав будильник на вісім ранку`; type a command and press Enter; or open Voice commands → Reminders & alarms. The assistant never saves spoken text automatically. Review the editable reminder, date, local IANA time zone and UTC timestamp, then Save.
- All 40 existing globe languages have localized controls, status and notification text. Automatic spoken time parsing is available in Ukrainian, Russian and English. Recognized reminder intent in other languages opens the manual date and time form. Ambiguous times always require manual confirmation.
- Sign in using the existing LightPoint account. Private reminder list, cancellation and device controls are separate from course progress, balances and voice-navigation routes.
- Notifications require explicit opt-in per browser device, then explicit checkbox per saved reminder. No automatic permission prompt. iOS supports web push in compatible Home Screen web apps; delivery and sound depend on the OS, browser, network and notification settings. The scheduler checks due work each minute; it is not an exact guaranteed alarm clock. A closed/offline or unsupported browser may not receive a notification. Without push, the private list shows due reminders when returning to the site and an open visible page may display a foreground alert.
- Push notifications only contain a random reminder ID and language; no reminder text, personal data, user ID or external navigation URL. Clicking opens the private list, requiring account authentication. Disconnect this device to revoke its registration, particularly on shared devices. If you log out in another project while the globe is closed, its worker cannot read localStorage account changes; any previously registered push is generic and contains no private text.
- Cancelling an upcoming scheduled reminder prevents dispatch. After the due time or dispatch claim, cancellation is too late; an accepted push is not proof of device receipt. A network-ambiguous dispatch is not retried to prevent duplicates.
- The server uses an indexed conditional due-work check every minute (one job, not one per user). It sends no HTTP request if no push work is due. VAPID private key is generated once on the server and stored in Vault; service-only RPCs retrieve it. The browser receives only the public key. The pg_net queue never carries a reusable credential: only an expiring one-use hashed dispatch ticket. Push endpoint validation allows only exact HTTPS provider hosts and paths, no custom ports, fragments, credentials or redirects. No arbitrary URL from a client is used for navigation.
- `schema.sql` is an additive migration. After deploying the verified edge function, enable the single job:
  ```sql
  select cron.schedule('sl-globe-alarms-v1','* * * * *',
    'select sun_globe_alarm_private.tick()')
  where not exists(select 1 from cron.job where jobname='sl-globe-alarms-v1');
  ```
  Do not duplicate the job or modify other project cron tasks.

## Verification
In-memory PostgreSQL-compatible fixture tests checked cross-account reads/inserts/cancellations, anonymous access, RLS protected device keys, service-only functions, duplicate active reminder and claim, cancelled reminder, no outbound work when empty, due-only scheduler, single-use ticket and VAPID storage. Mock transport exercised actual Web Push encryption/VAPID request construction, strict URL validation, redirect blocking, timeout and stable topic; no real device or user was involved. DOM mocks checked explicit save and push consent, account switch clearing, cancellation and 40-language controls; service worker mocks checked generic localized notifications and safe navigation. Production empty-queue dispatch returned HTTP 200 with 0 claimed/accepted/failed, generated one server-side VAPID key, and denied invalid-ticket and unauthenticated-key HTTP requests. Full delivery to a real user device is deliberately not tested without a user-created reminder and explicit device permission.

Technical references: Supabase [scheduled functions](https://supabase.com/docs/guides/functions/schedule-functions), [Vault](https://supabase.com/docs/guides/database/vault), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), Apple [Web Push](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers), [web-push library](https://github.com/web-push-libs/web-push).
