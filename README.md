# 1129Onboarder

Discord-Bot für Server 1129. Mit **/welcome setup** wählen Mitglieder mit **Server verwalten** und **Rollen verwalten** den Welcome-Kanal, die Gastrolle und bis zu 25 Allianzrollen direkt in Discord aus. Der Bot speichert die Auswahl und postet **Welcome to 1129** im gewählten Kanal. Eine vorhandene Nachricht desselben Bots im Kanal wird aktualisiert.

| Button | Farbe | Funktion |
| --- | --- | --- |
| Ingame Name | Blau | Setzt den Discord-Spitznamen auf diesem Server. |
| Alliance | Blau | Öffnet eine private Auswahlliste und ersetzt die bisherige konfigurierte Allianzrolle. |
| Guest | Grau | Fügt die Gastrolle unabhängig von der Allianzrolle hinzu. |

## Discord-App und Berechtigungen

Öffne deine Anwendung im [Discord Developer Portal](https://discord.com/developers/applications). Installiere sie per **Guild Install** mit **bot** und **applications.commands** auf Server 1129.

Gib dem Bot **Manage Nicknames** und **Manage Roles**. Im Welcome-Kanal braucht er **View Channel**, **Send Messages** und **Read Message History**. Ziehe die Bot-Rolle über die Gast- und Allianzrollen und über die Rollen der Mitglieder, deren Namen er ändern soll. Der Serverinhaber setzt seinen Spitznamen selbst. Discord-Rollen mit **Administrator**, **Manage Server** oder **Manage Roles** sowie Integrationsrollen stehen für die Selbstzuweisung nicht zur Verfügung.

## Vercel

Das Projekt nutzt **Other**, **Node.js 24** und einen verbundenen privaten **Vercel Blob** zum Speichern der Discord-Auswahl. Beim Verbinden des Speichers setzt Vercel `BLOB_READ_WRITE_TOKEN` automatisch. Hinterlege diese beiden Discord-Werte für **Production** und deploye danach neu.

| Variable | Herkunft |
| --- | --- |
| `DISCORD_PUBLIC_KEY` | **General Information → Public Key** im Developer Portal |
| `DISCORD_BOT_TOKEN` | **Bot → Token** im Developer Portal, in Vercel als **Secret** |

Trage unter **General Information → Interactions Endpoint URL** den Produktionsendpunkt ein, z. B. `https://1129onboarder.vercel.app/api/interactions`. Discord prüft den Endpunkt beim Speichern. Die bisherige Konfiguration aus Kanal- und Rollen-IDs gilt bis zur ersten erfolgreich gespeicherten Auswahl weiter, sofern sie vollständig hinterlegt ist.

## Befehl registrieren

Falls **/welcome setup** schon verfügbar ist, kannst du ihn direkt ausführen. Andernfalls kopiere im lokalen Repo die Vorlage in eine private `.env` und trage `DISCORD_BOT_TOKEN` ein. Ist der Bot nur auf einem Server installiert, erkennt das Skript diesen automatisch. Bei mehreren Servern kannst du `DISCORD_GUILD_ID` für Server 1129 ergänzen.

```powershell
Copy-Item .env.example .env
# Den Token in die lokale .env eintragen.
npm.cmd run register
```

Führe **/welcome setup** aus, wähle den Textkanal und die Rollen und sende das Formular ab. Mitglieder mit **Server verwalten** und **Rollen verwalten** können Rollen unter ihrer höchsten Rolle auswählen. Für Änderungen öffnest du denselben Befehl erneut. Nach einem Kanalwechsel funktionieren die Rollenauswahl und Namensänderung über das Panel im neu gewählten Kanal. Prüfe die drei Buttons einmal mit einem normalen Mitgliedskonto.

Lokale Prüfungen mit `npm test` verwenden simulierte Discord-Antworten.
