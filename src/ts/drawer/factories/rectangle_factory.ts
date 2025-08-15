import { AbstractFactory } from "./abstract_factory.js";
import { Rectangle } from "../shapes.js";
import { Point2D } from "../geometry.js";
import type { ShapeManager } from "../types.js";

export class RectangleFactory extends AbstractFactory<Rectangle> {
    public label = "Rechteck";
    constructor(sm: ShapeManager) { super(sm); }
    createShape(from: Point2D, to: Point2D) { return new Rectangle(from, to); }
}
