import { Appearance } from '../game/parts.mjs';

// Rendering snapshots never replace the state used by collisions, goals or saves.
export class MotionInterpolation {
    capture(world) {
        this.world = world;
        this.previousBeltAnchors = world.beltAnchors
            ? new Map([...world.beltAnchors].map(([id, anchor]) => [id, { ...anchor }]))
            : null;
        this.previous = new Map(
            world.parts.map((part) => [
                part.id,
                {
                    part,
                    x: part.x,
                    y: part.y,
                    type: part.type,
                    group: part.group,
                    width: part.width,
                    height: part.height,
                    hidden: !!(part.appearance & Appearance.HIDDEN),
                },
            ]),
        );
    }

    view(world, fraction) {
        if (this.world !== world || !Number.isFinite(fraction) || fraction >= 1) return world;
        const alpha = Math.max(0, fraction);
        const parts = world.parts.map((part) => {
            const previous = this.previous.get(part.id);
            // Births, replacements, visibility changes and cuts retain their native transition.
            if (
                !previous ||
                previous.part !== part ||
                previous.type !== part.type ||
                previous.group !== part.group ||
                previous.width !== part.width ||
                previous.height !== part.height ||
                previous.hidden !== !!(part.appearance & Appearance.HIDDEN)
            )
                return { ...part };
            return {
                ...part,
                x: previous.x + (part.x - previous.x) * alpha,
                y: previous.y + (part.y - previous.y) * alpha,
            };
        });
        const byId = new Map(parts.map((part) => [part.id, part]));
        for (const part of parts)
            if (part.focus) part.focus = byId.get(part.focus.id) ?? part.focus;
        const view = Object.create(world);
        view.parts = parts;
        view.part = (id) => byId.get(id) ?? null;
        view.runtimeOrder = world.runtimeOrder?.map((part) => byId.get(part.id));
        view.interpolated = true;
        if (world.beltAnchors) {
            view.beltAnchors = new Map(
                [...world.beltAnchors].map(([id, anchor]) => {
                    const previous = this.previousBeltAnchors?.get(id);
                    return [
                        id,
                        previous
                            ? {
                                  ...anchor,
                                  x: previous.x + (anchor.x - previous.x) * alpha,
                                  y: previous.y + (anchor.y - previous.y) * alpha,
                              }
                            : anchor,
                    ];
                }),
            );
        }
        return view;
    }
}
