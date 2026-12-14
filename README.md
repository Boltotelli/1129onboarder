# 1129Onboarder

Discord-Bot für Server 1129. **/welcome setup** veröffentlicht **Welcome to 1129** in **#welcome** oder aktualisiert die vorhandene Nachricht desselben Bots.

| Button | Farbe | Funktion |
| --- | --- | --- |
| Ingame Name | Blau | Öffnet ein Formular und setzt den Discord-Spitznamen auf diesem Server. |
| Alliance | Blau | Öffnet eine private Auswahlliste. Ersetzt beim Wechsel die bisherige konfigurierte Allianzrolle. |
| Guest | Grau | Fügt die Gastrolle unabhängig von der Allianzrolle hinzu. |

## 1. Discord-App und Rollen

Erstelle eine Anwendung im [Discord Developer Portal](https://discord.com/developers/applications) oder verwende die bestehende Welcome-App. Installiere sie per **Guild Install** mit den Scopes **bot** und **applications.commands** auf Server 1129.

Gib der Bot-Rolle **Manage Nicknames** und **Manage Roles** sowie in **#welcome** die Berechtigungen **View Channel**, **Send Messages** und **Read Message History**. Ziehe die Bot-Rolle über die Gast- und Allianzrollen und über die Rollen der Mitglieder, deren Namen der Bot ändern soll. Der Serverinhaber setzt seinen Spitznamen selbst. Verwende für die Auswahl nur Rollen, die sich Mitglieder selbst zuweisen dürfen.

## 2. Vercel

Importiere das Repo als Vercel-Projekt mit **Other** und **Node.js 24**. Trage die folgenden Umgebungsvariablen für **Production** ein und deploye anschließend erneut, wenn bereits ein Deployment existiert.

| Variable | Herkunft |
| --- | --- |
| `DISCORD_APPLICATION_ID` | **General Information → Application ID** |
| `DISCORD_PUBLIC_KEY` | **General Information → Public Key** |
| `DISCORD_BOT_TOKEN` | **Bot → Token**, als geschützten Produktionswert in Vercel hinterlegen |
| `DISCORD_GUILD_ID` | ID des gesamten Discord-Servers |
| `WELCOME_CHANNEL_ID` | ID von **#welcome** |
| `GUEST_ROLE_ID` | ID der Gastrolle |
| `ALLIANCE_ROLE_IDS` | 1–25 Rollen-IDs, kommagetrennt in der gewünschten Menü-Reihenfolge |

Discord-IDs findest du mit aktivem **Entwicklermodus** per Rechtsklick und **ID kopieren**. Trage im Developer Portal unter **General Information → Interactions Endpoint URL** den erreichbaren Produktionsendpunkt ein, z. B. `https://1129onboarder.vercel.app/api/interactions`. Discord prüft den Endpunkt beim Speichern.

## 3. Befehl registrieren und testen

Kopiere im lokalen Repo die Vorlage in eine private `.env`. Für die Registrierung reichen `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID` und `DISCORD_BOT_TOKEN`. Lade die ausgefüllte Datei niemals ins öffentliche Repo.

```powershell
Copy-Item .env.example .env
# Die drei Werte in .env eintragen.
npm.cmd run register
```

Führe **/welcome setup** als Discord-Administrator aus. Der Befehl ist serverweit verfügbar und veröffentlicht gezielt in **#welcome**. Prüfe die Buttons mit einem normalen Mitgliedskonto. Die Route verifiziert Discord-Anfragen und verarbeitet die Aktionen über die Discord-API. Für den laufenden Betrieb genügt die Vercel-Funktion.

Lokale Prüfungen mit `npm test` verwenden simulierte Discord-Antworten.
