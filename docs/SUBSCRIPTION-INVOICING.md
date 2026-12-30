# Equitensa Pay und Finance · Abrechnung

## Betrieb

1. Vor dem Serverwechsel die PostgreSQL-Migration mit `npm run db:migrate` ausführen. Die Tabelle `subscription_documents` speichert Aufträge und verschlüsselte Rechnungen. Datenbank und ACCOUNT_ENCRYPTION_KEY gesichert aufbewahren. Ein Schlüsselwechsel ohne Umschlüsselung macht das Archiv unlesbar.
2. Java und Mustang CLI unter `var/tools/Mustang-CLI-2.26.0.jar` sowie eine einbettbare PDF-Schrift bereitstellen. Die Prüfung mit `RUN_INVOICE_VALIDATORS=yes` und `node --test tests/subscription-ledger.test.js` ausführen.
3. Im Inhaberbereich den deutschen Rechnungsaussteller einschließlich Kontakt, Steuernummer, optionaler USt-IdNr. und Bankverbindung speichern. SMTP inklusive der Absenderadresse prüfen. Für Deutschland Bestätigung, Willkommen, Rechnung, Zahlungseingang und Erinnerung prüfen.
4. Stripe Tax und Standardsteuersätze deaktivieren. Karte und SEPA-Lastschrift sowie jährliche Pay-Preise (1.428, 2.988, 5.988 EUR) einrichten. Die Rechnung verwendet die Nummer und die Beträge der finalisierten Stripe-Rechnung. Stripe-Kopfzeile, Bankdaten, E-Mail-Versand und automatische Erinnerungen auf Doppelversand prüfen. Für den Rechnungskauf PAY_INVOICES=enabled setzen. Finance benötigt zusätzlich die eigene Freischaltung.
5. Signierten Webhook auf `/api/billing/webhook` für checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired, customer.subscription.updated, customer.subscription.deleted, invoice.finalized, invoice.paid, invoice.voided und invoice.marked_uncollectible aktivieren. Vor Freigabe den kompletten Ablauf in einer isolierten Testumgebung prüfen. Der laufende Dokumentenversand verarbeitet ausschließlich Live-Ereignisse. Lokale Tests verwenden simulierte Stripe- und SMTP-Antworten.
6. Im Kundenkonto unter Abrechnung PDF und XML öffnen. Pro Markt IBAN, Betrag, Rechnungsnummer, Leistungszeitraum, Zahlungsziel, Umsatzsteuer, XML und Zahlungseingang abgleichen. Bereits bezahlte Käufe haben keinen Überweisungs-QR. Bei späterer Zahlung bleibt die ursprüngliche Rechnung unverändert. Die Bestätigung dokumentiert den Zahlungseingang.

Bei Rechnungskauf gilt PENDING_PAYMENT bis zur Fälligkeit nach 14 Tagen plus 72 Stunden. Danach bleibt das Rechnungsarchiv erreichbar. Eine bestätigte Zahlung hebt die Sperre auf. Bestehende offene Rechnungen ohne gespeichertes Fälligkeitsdatum vor der Migration mit Stripe abgleichen.

## Ausnahmen

- Unterstützt werden einfache EUR-Abonnements mit einer Position. Endpreise. Gemäß § 19 UStG wird keine Umsatzsteuer berechnet. Berechtigung und Umsatzgrenzen vor Produktivbetrieb und laufend prüfen. Verkauf nur an Unternehmen in Deutschland. Abweichende Länder, Rabatte, Gutschriften oder Teilzahlungen erfordern Prüfung. Die Prüfung des Dokuments findet nach der Stripe-Finalisierung statt. Sie verhindert keine falsche Steuerkonfiguration bei Stripe.
- Der Hintergrundprozess prüft Aufträge jede Minute. Nach Fehlern wird erneut versucht. Ein erfolgreicher SMTP-Versand ist keine Zustellgarantie. Bei einem Ausfall zwischen SMTP-Annahme und Datenbankspeicherung ist ein Doppelversand möglich.
- Bei Überweisung erst nach Bankabgleich als bezahlt markieren. Die Aktion meldet den Geldeingang an Stripe. Der signierte Zahlungswebhook aktualisiert den Zugang. Bei unklarer Antwort den Stripe-Status prüfen.
- Vor der Freigabe den Empfang deutscher ZUGFeRD-/XRechnung-Dokumente, österreichischer ebInterface- und slowenischer e-SLOG-Dateien mit dem vorgesehenen Empfänger prüfen. Die Software versendet Anhänge per E-Mail und übermittelt keine Dokumente an staatliche Portale oder über Peppol.
