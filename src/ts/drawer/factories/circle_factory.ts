import { AbstractFactory } from "./abstract_factory.js";
import { Circle } from "../shapes.js";
import { Point2D } from "../geometry.js";
import type { ShapeManager } from "../types.js";

export class CircleFactory extends AbstractFactory<Circle> {
    public label = "Kreis";
    constructor(sm: ShapeManager) { super(sm); }
    createShape(from: Point2D, to: Point2D) {
        const r = Math.hypot(from.x - to.x, from.y - to.y);
        return new Circle(from, r);
    }
}
