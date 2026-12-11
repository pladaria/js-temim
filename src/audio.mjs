// Keep original resource IDs at the call sites for the later sound backend.
export class AudioBackend {
    playMusic(_resourceId) {}
    stopMusic() {}
    playEffect(_soundId) {}
    stopEffects() {}
    dispose() {}
}
