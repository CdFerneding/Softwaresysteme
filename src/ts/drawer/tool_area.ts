import { LineFactory } from "./factories/line_factory.js";
import type { ShapeFactory } from "./types.js";

export class ToolArea {
    private selectedShape?: ShapeFactory;
    private domElms: HTMLElement[] = [];
    // shapeSelector chooses Line by default (otherwise no shape factory selected will often print)
    private shapesSelector: ShapeFactory[] = [];

    constructor(shapesSelector: ShapeFactory[], private menue: Element) {
        this.shapesSelector = shapesSelector;
        this.render();
        this.selectFactory(this.shapesSelector[0], this.domElms[0]);
    }

    private render() {
        this.domElms = [];
        this.menue.innerHTML = "";
        this.shapesSelector.forEach(sl => {
            const li = document.createElement("li");
            li.innerText = sl.label;
            this.menue.appendChild(li);
            this.domElms.push(li);
            li.addEventListener("click", () => this.selectFactory(sl, li));
        });
    }

    private selectFactory(sl: ShapeFactory, domElm: HTMLElement) {
        this.domElms.forEach(e => e.classList.remove("marked"));
        this.selectedShape = sl;
        domElm.classList.add("marked");
    }

    addTool(factory: ShapeFactory) {
        this.shapesSelector.push(factory);
        this.render();
    }

    getSelectedShape(): ShapeFactory {
        if (!this.selectedShape) throw new Error("No shape factory is currently selected.");
        return this.selectedShape;
    }
}
