import type { ShapeFactory, ShapeManager } from "../types.js";
import { Line, Triangle } from "../shapes.js";
import { Point2D } from "../geometry.js";

export class TriangleFactory implements ShapeFactory {
    public label = "Dreieck";

    private from?: Point2D;
    private tmpTo?: Point2D;
    private tmpLine?: Line;
    private thirdPoint?: Point2D;
    private tmpShape?: Triangle;

    constructor(readonly shapeManager: ShapeManager) { }

    handleMouseDown(x: number, y: number) {
        if (this.tmpShape) {
            this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
            if (this.from && this.tmpTo) this.shapeManager.addShape(new Triangle(this.from, this.tmpTo, new Point2D(x, y)), false);
            this.from = undefined; this.tmpTo = undefined; this.tmpLine = undefined; this.thirdPoint = undefined; this.tmpShape = undefined;
        } else {
            this.from = new Point2D(x, y);
        }
    }

    handleMouseUp(x: number, y: number) {
        if (this.tmpLine) {
            this.shapeManager.removeShapeWithId(this.tmpLine.id, false);
            this.tmpLine = undefined; this.tmpTo = new Point2D(x, y); this.thirdPoint = new Point2D(x, y);
            if (this.from && this.tmpTo && this.thirdPoint) {
                this.tmpShape = new Triangle(this.from, this.tmpTo, this.thirdPoint);
                this.shapeManager.addShape(this.tmpShape);
            }
        }
    }

    handleMouseMove(x: number, y: number) {
        if (!this.from) return;
        if (this.tmpShape) {
            if (!this.thirdPoint || this.thirdPoint.x !== x || this.thirdPoint.y !== y) {
                this.thirdPoint = new Point2D(x, y);
                if (this.tmpShape) this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
                if (this.from && this.tmpTo && this.thirdPoint) {
                    this.tmpShape = new Triangle(this.from, this.tmpTo, this.thirdPoint);
                    this.shapeManager.addShape(this.tmpShape);
                }
            }
        } else {
            if (!this.tmpTo || (this.tmpTo.x !== x || this.tmpTo.y !== y)) {
                this.tmpTo = new Point2D(x, y);
                if (this.tmpLine) this.shapeManager.removeShapeWithId(this.tmpLine.id, false);
                this.tmpLine = new Line(this.from, this.tmpTo);
                this.shapeManager.addShape(this.tmpLine);
            }
        }
    }
}
