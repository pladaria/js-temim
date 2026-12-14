import assert from 'node:assert/strict';
import { Appearance, PartType } from '../src/game/parts.mjs';

const ORIENTATION_MASK = Appearance.FLIP_X | Appearance.FLIP_Y;

export async function checkInclineOrientation({ evaluate, send, screenshot }) {
    const initial = await evaluate(`({ id: temim.world.puzzle.id,
        save: structuredClone(temim.save.data), suspended: temim.suspended })`);
    try {
        const handle = await evaluate(`(() => {
            temim.suspended = false;
            delete temim.save.data.machines['puzzle:26'];
            temim.openPuzzle(26); temim.command('edit');
            if (!temim.editor.place(50,248,168) || !temim.editor.resize(2))
                throw new Error('Cannot place the puzzle-26 incline');
            temim.hoveredPart=50;
            Object.assign(temim.pointer,{x:280-temim.camera.x,y:184-temim.camera.y,inside:true});
            temim.draw();
            const region=temim.ui.regions.find(r=>r.action==='flip-vertical');
            if (!region) throw new Error('Missing vertical flip handle');
            const b=temim.canvas.getBoundingClientRect();
            return {x:b.left+(region.x+region.width/2)*b.width/640,
                y:b.top+(region.y+region.height/2)*b.height/440};
        })()`);
        for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
            await send('Input.dispatchMouseEvent', {
                type,
                ...handle,
                button: type === 'mouseMoved' ? 'none' : 'left',
                buttons: type === 'mousePressed' ? 1 : 0,
                clickCount: 1,
            });
        }
        assert.equal(await evaluate(`temim.world.part(50).appearance & ${ORIENTATION_MASK}`), 0);
        const impacts = await evaluate(`(() => {
            const ramp=temim.world.part(50);
            // Recreate a saved double mirror written by the old port.
            ramp.appearance|=${ORIENTATION_MASK};
            temim.persistMachine();
            temim.openPuzzle(26); temim.command('edit');
            if (temim.world.part(50).appearance&${ORIENTATION_MASK})
                throw new Error('Legacy incline flags were not converted');
            if (temim.world.part(50).x!==248 || temim.world.part(50).y!==168)
                throw new Error('Legacy conversion moved the incline');
            const results=[];
            for(const mode of ['original','enhanced']) {
                temim.setPhysicsMode(mode);temim.command('run');
                const sim=temim.simulation, incline=sim.body(50);
                const ball=sim.spawn(${PartType.CANNONBALL},incline.x+20,incline.y-80,'moving');
                let impact=null;
                for(let step=0;step<sim.updatesPerSecond*3;step++) {
                    sim.update({continueAfterCompletion:true});
                    if (ball.contact?.target===incline) {
                        impact={mode,x:ball.x,y:ball.y,vx:ball.velocityX,
                            edge:ball.contact.borderIndex};
                        break;
                    }
                }
                if (!impact || impact.edge!==0 || impact.vx<=0)
                    throw new Error('Cannonball went against the visible slope in '+mode);
                results.push(impact);temim.stop();
            }
            temim.draw();return results;
        })()`);
        if (screenshot) await screenshot('incline-orientation');
        return { nativeFlipHandle: true, legacySave: true, cannonballImpacts: impacts };
    } finally {
        await evaluate(`temim.stop(); temim.save.data=${JSON.stringify(initial.save)};
            temim.openPuzzle(${initial.id});temim.save.write();
            temim.suspended=${initial.suspended};temim.draw()`);
    }
}
