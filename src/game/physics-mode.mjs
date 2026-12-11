export const PhysicsMode = Object.freeze({ ORIGINAL: 'original', ENHANCED: 'enhanced' });
export const ORIGINAL_UPDATES_PER_SECOND = 1000 / 55;
export const ENHANCED_UPDATES_PER_SECOND = 60;

export function resolvePhysicsMode(value) {
    return value === PhysicsMode.ENHANCED ? PhysicsMode.ENHANCED : PhysicsMode.ORIGINAL;
}
