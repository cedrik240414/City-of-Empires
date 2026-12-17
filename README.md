# City of Empires

3D-Open-World-Actionspiel im Browser (Three.js). Die Stadt „Port Imperia“ mit Hochhäusern, Läden, Park,
Strand, Krankenhaus, Polizeirevier, Waffenladen und einer Militärbasis mit Panzer, Hubschrauber und Jet.
Alle Namen, Figuren und Orte sind frei erfunden.

## Starten

```bash
npm install
node build.mjs          # erzeugt dist/index.html (eine einzige Datei)
node build.mjs --serve  # baut und startet einen Server auf http://localhost:8080
```

`dist/index.html` lässt sich auch direkt im Browser öffnen.

## Steuerung

| Zu Fuß | | Fahrzeug | |
|---|---|---|---|
| W A S D | Laufen | W / S | Gas / Bremse |
| Shift | Sprinten | A / D | Lenken |
| Alt / Strg | Gehen | Leertaste | Handbremse |
| Leertaste | Springen | H | Hupe |
| C | Ducken | N | Sirene (Polizei) |
| F | Ein-/Aussteigen | | |
| Rechtsklick | Zielen | M | Karte |
| Linksklick | Schießen | Esc | Pause / Einstellungen |
| R | Nachladen | V | Kameraabstand |
| 1–8 / Mausrad | Waffe wählen | Q | Vorherige Waffe |

Auf Tablets und Handys erscheint automatisch eine Touch-Steuerung: links ziehen = Laufen/Fahren (ganz außen = Sprinten), rechts wischen = Umsehen, Tasten rechts für Feuer, Zielen, Springen, Ein-/Aussteigen, Nachladen, Waffe, Karte.

## Konto und Spieler-Menü

Beim Start meldet man sich mit Name und Passwort an (oder legt ein neues Konto an). Konten werden nur lokal im Browser
gespeichert (Passwort als SHA-256-Prüfsumme), zusammen mit dem Geld. Im Spieler-Menü (Taste **K** bzw. Touch-Taste **MENÜ**)
kann man einen Sportwagen spawnen, Unsterblichkeit ein-/ausschalten und Geld bekommen.

## Technik

- Prozedurale Stadt, Texturen, Figuren, Fahrzeuge, Waffen und Sounds – keine externen Assets
- Tag-/Nacht-Zyklus mit physikalischem Himmel, Sonnen-Schatten, Reflexionen, Bloom,
  filmischem Color-Grading und Lichtkegeln der Straßenlaternen
- Figuren mit Skelett, prozeduralem Gang, Zwei-Knochen-IK für Waffen, Nachlade-, Treffer- und Sterbeanimationen
- Fahrphysik mit Federung, Drift und Schaden; Panzer, Hubschrauber
- KI: Fußgänger, Verkehr mit Ampeln, Polizei mit Fahndungsstufen 1–5 und Hubschrauber, Soldaten in der Basis
- 5 Missionen, Waffenladen, Qualitätsstufen (Niedrig bis Ultra)
