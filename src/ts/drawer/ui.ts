import type { CanvasEvent } from "./types.js";
import type { Canvas } from "./canvas.js";
import { shapeToWire } from "./wire.js";
import { getCurrentCanvas } from "./index.js";

export class EventLog {
    private events: CanvasEvent[] = [];

    constructor(
        private sendAddShape: (shape: any) => void, 
        private sendDeleteShape: (id: number) => void
    ) {}

    log(e: CanvasEvent, opts: { broadcast?: boolean } = {}) {
        const { broadcast = true } = opts;
        this.events.push(e);

        // If this event came from WS replay, do not rebroadcast.
        if (!broadcast) return;

        switch (e.type) {
            case "add": {
                this.sendAddShape(shapeToWire(e.shape));
                break;
            }

            case "remove": {
                this.sendDeleteShape(e.shapeId);
                break;
            }

            case "fillColor": {
                const canvas = getCurrentCanvas();
                if (!canvas) break;
                for (const id of e.shapeIds) {
                    const s = canvas.getAllShapes().find(s => s.id === id);
                    if (!s) continue;                 // shape might be gone
                    this.sendDeleteShape(id);         // drop old
                    this.sendAddShape(shapeToWire(s)); // add with updated fill
                }
                break;
            }

            case "strokeColor": {
                const canvas = getCurrentCanvas();
                if (!canvas) break;
                for (const id of e.shapeIds) {
                    const s = canvas.getAllShapes().find(s => s.id === id);
                    if (!s) continue;
                    this.sendDeleteShape(id);
                    this.sendAddShape(shapeToWire(s)); // add with updated stroke
                }
                break;
            }

            case "zOrder": {
                const canvas = getCurrentCanvas();
                if (!canvas) break;

                const ids = new Set(e.shapeIds);

                if (e.direction === "front") {
                    // Bring selected to top: delete then re-add ONLY the selected (keeps others untouched).
                    // Re-add in current draw order to preserve relative order among selected.
                    const ordered: any[] =
                        (canvas as any).getShapesInDrawOrder?.() ?? canvas.getAllShapes();
                    for (const s of ordered) {
                        if (!ids.has(s.id)) continue;
                        this.sendDeleteShape(s.id);
                        this.sendAddShape(shapeToWire(s));
                    }
                } else {
                    // Send selected to back:
                    // Rebuild full stack so selected end up behind others.
                    const ordered: any[] =
                        (canvas as any).getShapesInDrawOrder?.() ?? canvas.getAllShapes();

                    // delete all
                    for (const s of ordered) this.sendDeleteShape(s.id);

                    // add selected first (back), then others (above)
                    const selected = ordered.filter(s => ids.has(s.id));
                    const others = ordered.filter(s => !ids.has(s.id));

                    for (const s of selected) this.sendAddShape(shapeToWire(s));
                    for (const s of others) this.sendAddShape(shapeToWire(s));
                }
                break;
            }

            case "move": {
                // e.shapes already hold final geometry; colors come along in arrays.
                for (let i = 0; i < e.shapes.length; i++) {
                    const s = e.shapes[i];
                    (s as any).strokeColor = e.strokeColors[i];
                    (s as any).fillColor = e.fillColors[i];

                    this.sendDeleteShape(s.id);
                    this.sendAddShape(shapeToWire(s));
                }
                break;
            }

            // No WS broadcast for selection events
            case "select":
            case "clearSelection":
                break;
        }
    }
    getEvents() { return this.events; }

    replayUntil(index: number, canvas: Canvas) {
        canvas.isReplaying = true;
        canvas.reset();
        for (let i = 0; i <= index; i++) this.apply(canvas, this.events[i]);
        canvas.draw();
        canvas.isReplaying = false;
    }

    private apply(canvas: Canvas, e: CanvasEvent) {
        // same switch body as before
        switch (e.type) {
            case "add": e.shape.fillColor = "transparent"; e.shape.strokeColor = "black"; canvas.addShape(e.shape, false, { source: "replay" }); break;
            case "remove": canvas.removeShapeWithId(e.shapeId, false, { source: "replay" }); break;
            case "select":
                canvas.clearSelection();
                e.shapeIds.forEach(id => {
                    const s = canvas.getAllShapes().find(x => x.id === id);
                    if (s) canvas.addToSelection(s);
                });
                break;
            case "clearSelection": canvas.clearSelection(); break;
            case "fillColor":
                for (const id of e.shapeIds) {
                    const s = canvas.getAllShapes().find(x => x.id === id);
                    if ((s as any)?.fillColor !== undefined) (s as any).fillColor = e.color;
                }
                break;
            case "strokeColor":
                for (const id of e.shapeIds) {
                    const s = canvas.getAllShapes().find(x => x.id === id);
                    if ((s as any)?.strokeColor !== undefined) (s as any).strokeColor = e.color;
                }
                break;
            case "zOrder":
                e.direction === "front" ? canvas.moveSelectionToFront() : canvas.moveSelectionToBack();
                break;
            case "move":
                e.shapes.forEach((shape, i) => {
                    canvas.removeShapeWithId(shape.id, true, { source: "replay" });
                    (shape as any).fillColor = e.fillColors[i];
                    (shape as any).strokeColor = e.strokeColors[i];
                    canvas.addShape(shape, true, { source: "replay" });
                });
                break;
        }
    }
}

export function renderEventStream(container: HTMLElement, eventLog: EventLog, canvas: Canvas) {
    container.innerHTML = "";
    eventLog.getEvents().forEach((event, idx) => {
        const div = document.createElement("div");
        div.className = "event-entry";
        div.style.border = "1px solid #ccc";
        div.style.margin = "4px";
        div.style.padding = "4px";
        //div.style.cursor = "pointer";
        div.textContent = `${idx}: ${event.type}`;
        //div.addEventListener("click", () => eventLog.replayUntil(idx, canvas)); disable the replay function
        container.appendChild(div);
    });
}
