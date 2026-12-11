import { SoundBankLoader, SpessaSynthProcessor, SpessaLog } from '../vendor/spessasynth.mjs';
import { SampleSequencer } from './sample-sequencer.mjs';

export class MusicEngine {
    constructor(bank, sampleRate) {
        SpessaLog.setLogLevel(false, true, false);
        this.synth = new SpessaSynthProcessor(sampleRate, {
            maxBufferSize: 128,
            decodedSampleBudget: 64 * 1024 * 1024,
            eventsEnabled: false,
        });
        this.synth.setSystemParameter('voiceCap', 128);
        this.synth.setSystemParameter('autoAllocateVoices', false);
        this.synth.soundBankManager.addSoundBank(
            SoundBankLoader.fromArrayBuffer(bank),
            'generaluser',
        );
        this.sequencer = new SampleSequencer(this.synth, sampleRate);
    }

    dispose() {
        this.sequencer.stop();
        this.synth.destroy();
    }
}
