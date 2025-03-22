import AbstractView from "./AbstractView.js";

export default class extends AbstractView {
    constructor() {
        super();
        this.setTitle("Hallo");
    }

    async getHtml() {
        try {
            // API-Daten abrufen
            const response = await fetch('/api/hello');
            if (!response.ok) {
                throw new Error('Fehler beim Abrufen der Daten');
            }
            const data = await response.json();

            // HTML mit den Daten generieren
            return `
                <h2>${data.title || 'Kein Titel vorhanden'}</h2>
                <p>${data.description || 'Keine Beschreibung verfügbar'}</p>
                <p><a href="/" class="nav__link" data-link>Index Seite</a></p>
            `;
        } catch (error) {
            console.error(error);
            return `<p>Fehler beim Laden der Seite.</p>`;
        }
    }
}