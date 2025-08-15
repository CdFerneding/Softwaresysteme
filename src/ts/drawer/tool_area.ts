import type { ShapeFactory } from "./types.js";

export class ToolArea {
    private selectedShape?: ShapeFactory;
    private domElms: HTMLElement[] = [];
    private shapesSelector: ShapeFactory[] = [];
    private drawingEnabled = true;

    constructor(shapesSelector: ShapeFactory[], private menue: Element) {
        this.shapesSelector = shapesSelector;
        this.render();
        this.selectFactory(this.shapesSelector[0], this.domElms[0]); // default first tool
    }

    private isSelectionFactory(sl: ShapeFactory) {
        return sl.constructor.name === "SelectionFactory";
    }

    setDrawingEnabled(enabled: boolean) {
        this.drawingEnabled = enabled;
        // update UI affordances
        this.domElms.forEach((li, idx) => {
            const sl = this.shapesSelector[idx];
            const disable = !enabled && !this.isSelectionFactory(sl);
            li.classList.toggle("disabled", disable);
            li.setAttribute("aria-disabled", disable ? "true" : "false");
            // avoid removing listeners; we gate in selectFactory below
            li.style.pointerEvents = disable ? "none" : "auto";
            li.style.opacity = disable ? "0.5" : "1";
        });
        // if a non-selection tool is currently selected and drawing gets disabled,
        // switch to Selection
        if (!enabled && this.selectedShape && !this.isSelectionFactory(this.selectedShape)) {
            const idx = this.shapesSelector.findIndex(sl => this.isSelectionFactory(sl));
            if (idx >= 0) this.selectFactory(this.shapesSelector[idx], this.domElms[idx]);
        }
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
        // apply current enable/disable styling
        this.setDrawingEnabled(this.drawingEnabled);
    }

    private selectFactory(sl: ShapeFactory, domElm: HTMLElement) {
        // gate: if drawing is disabled, only allow Selection
        if (!this.drawingEnabled && !this.isSelectionFactory(sl)) return;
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