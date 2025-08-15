import { Point2D } from "../geometry.js";
import type { ShapeFactory, ShapeManager } from "../types.js";

export abstract class AbstractFactory<T> implements ShapeFactory {
    private from?: Point2D;
    private tmpTo?: Point2D;
    private tmpShape?: any;

    constructor(readonly shapeManager: ShapeManager) { }
    abstract label: string;
    abstract createShape(from: Point2D, to: Point2D): T;

    handleMouseDown(x: number, y: number) { this.from = new Point2D(x, y); }

    handleMouseUp(x: number, y: number) {
        if (this.tmpShape) this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
        if (this.from) this.shapeManager.addShape(this.createShape(this.from, new Point2D(x, y)) as any, false);
        this.from = undefined;
    }

    handleMouseMove(x: number, y: number) {
        if (!this.from) return;
        if (!this.tmpTo || (this.tmpTo.x !== x || this.tmpTo.y !== y)) {
            this.tmpTo = new Point2D(x, y);
            if (this.tmpShape) this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
            this.tmpShape = this.createShape(this.from, new Point2D(x, y));
            this.shapeManager.addShape(this.tmpShape as any);
        }
    }
}
