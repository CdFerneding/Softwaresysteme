import type { ShapeFactory } from "../types.js";
import type { Canvas } from "../canvas.js";

export class SelectionFactory implements ShapeFactory {
    public label = "Auswahl";
    private overlappingShapes: any[] = [];
    private overlapIndex = 0;

    constructor(private shapeManager: Canvas) { }

    handleMouseDown(x: number, y: number, altKey: boolean = false, ctrlKey: boolean = false) {
        const hits = this.shapeManager.getAllShapes().filter(s => s.contains(x, y));
        if (hits.length === 0) {
            this.overlappingShapes = []; this.overlapIndex = 0; this.shapeManager.clearSelection();
        } else {
            if (altKey) {
                if (JSON.stringify(this.overlappingShapes) !== JSON.stringify(hits)) {
                    this.overlappingShapes = hits; this.overlapIndex = 0;
                } else {
                    this.overlapIndex = (this.overlapIndex + 1) % hits.length;
                }
                const current = this.overlappingShapes[this.overlapIndex];
                this.shapeManager.setSelectedShape(current);
            } else if (ctrlKey) {
                hits.forEach(shape => this.shapeManager.addToSelection(shape));
            } else {
                this.shapeManager.setSelectedShape(hits[0]);
                this.overlappingShapes = hits; this.overlapIndex = 0;
            }
        }
        this.shapeManager.draw();
    }
    handleMouseUp(): void { }
    handleMouseMove(): void { }
}
