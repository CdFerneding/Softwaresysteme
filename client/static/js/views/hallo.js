import AbstractView from "./AbstractView.js";

export default class extends AbstractView {
    constructor() {
        super();
        this.setTitle("Hallo");
    }

    async getHtml() {
        return `
            <h2>Auch wenn programmieren Spaß macht, würde Ich gerade viel lieber Outer Wilds spielen.</h2>
            <p><a href="/index" class="nav__link" data-link>Index Seite</a></p>
        `;
    }
}