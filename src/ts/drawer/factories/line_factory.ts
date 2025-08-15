import { AbstractFactory } from "./abstract_factory.js";
import { Line } from "../shapes.js";
import { Point2D } from "../geometry.js";
import type { ShapeManager } from "../types.js";

export class LineFactory extends AbstractFactory<Line> {
    public label = "Linie";
    constructor(sm: ShapeManager) { super(sm); }
    createShape(from: Point2D, to: Point2D) { return new Line(from, to); }
}
