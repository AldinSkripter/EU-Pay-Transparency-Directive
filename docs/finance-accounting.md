# Equitensa Finance · Buchhaltungs-Integrationen

## Einrichtung

Unter Firma & Design → Buchhaltungs-Integrationen den eigenen Dienst wählen. Voraussetzung ist ein deutscher Finance-Zugang in Business oder Pro. Rechnungen und Demo schalten keine externen Aufrufe frei. Pay-Zugänge allein reichen nicht aus.

| Dienst | Zugang | Übertragung |
| --- | --- | --- |
| [Lexware Office](https://developers.lexware.io/docs/) | API-Schlüssel, Kontakte lesen, Belege lesen und schreiben, Datei-Upload | Inlandsrechnung als salesinvoice über Sammelkunde, Kategorie Einnahmen bzw. Kleinunternehmer, dann Original bis 5 MB |
| [sevdesk 2.0](https://api.sevdesk.de/) | API-Token mit Zugriff auf Kontakte, Adressen, Kommunikationswege, Belegkonten und Belege | Inlandsrechnung als Einnahme-Entwurf mit Original. Erlöskonto nach Steuerregel und Steuersätzen auswählen |
| [BuchhaltungsButler](https://app.buchhaltungsbutler.de/docs/api/v1/) | API-Client, API-Secret und API-Key des Mandanten | Debitoren abrufen, Original als invoice outbound hochladen |
| [Candis](https://hilfe.candis.io/de/articles/258425-automatischer-dokumenteneingang-einsehen-und-hinterlegen) | Individuelle Importadresse unter candis.io und eingerichteter SMTP-Versand. Optional vorhandenes OAuth-Access-Token zur Organisationsabfrage | Original per Mail. In Candis den [Belegtyp Rechnungsausgang](https://hilfe.candis.io/de/articles/281144-ausgangsrechnungen-in-candis-hochladen) prüfen. Kein Abruf von Debitoren, kein direkter DATEV-Versand |

Der Verbindungstest liest eine Kundenseite. Schreibrechte werden erst bei einer Übertragung geprüft. Bei Candis prüft er das Adressformat und die SMTP-Konfiguration, optional auch das Token. Er prüft weder die Zustellung noch die Zuordnung der Adresse zur Organisation. Die Anwendung erneuert OAuth-Token nicht.

## Ablauf

1. Kunden synchronisieren, Einträge auswählen, fehlende Länder ergänzen und importieren. Ein Import übernimmt bis zu 50 Datensätze je Seite. Pro Firma gilt das bestehende Limit von 500 Kontakten. Bereits bekannte externe IDs, identische E-Mail-Adressen oder gleiche Namen mit gleicher Postleitzahl werden übersprungen. Vorhandene Kundendaten bleiben unverändert.
2. Unter Verkauf eine ausgestellte Rechnung mit archiviertem ZUGFeRD-PDF oder XRechnung-XML wählen. Entwürfe, Stornos, Testbelege und reine PDF-Rechnungen sind ausgeschlossen.
3. Ziel und Rechnungsnummer prüfen und bestätigen. Nur die archivierte Originaldatei wird versandt. Eine erfolgreiche Übertragung ersetzt keine Prüfung und Buchung im Zielsystem.
4. Bei unklarem Status den Beleg im Zielsystem anhand der Rechnungsnummer und gegebenenfalls der externen ID abgleichen. Nach einem Übertragungsversuch bleibt die Kombination aus Rechnung und Dienst gesperrt. Fehlende Anhänge beim vorhandenen Beleg manuell ergänzen. Auch nach Löschen des Schlüssels bleibt die Übertragungshistorie erhalten.

## Prüfung vor der Freigabe

Mit autorisierten Testmandanten pro Dienst Empfang, Dokumenttyp, Dateiintegrität, Rechnungsnummer, Betrag, Datum und Steuern prüfen. Für sevdesk zusätzlich den Kontenrahmen prüfen. In Candis den Eingang und den Belegtyp kontrollieren. Die automatisierten Tests verwenden simulierte Antworten und führen keine externen Buchungen aus.
