// Plays the device audio stream (Opus, 48 kHz stereo) with WebCodecs + Web Audio, keeping latency low.
export class AudioPlayer {
  constructor() {
    this.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    this.gain = this.ctx.createGain();
    this.gain.connect(this.ctx.destination);
    this.nextTime = 0;
    this.decoder = null;
    this.configured = false;
  }

  configure(opusHead) {
    if (this.decoder) {
      try {
        this.decoder.close();
      } catch {
        /* ignore */
      }
    }
    this.decoder = new AudioDecoder({
      output: (data) => this.play(data),
      error: (e) => console.warn('audio decoder', e),
    });
    const cfg = { codec: 'opus', sampleRate: 48000, numberOfChannels: 2 };
    if (opusHead && opusHead.length >= 19) cfg.description = opusHead;
    this.decoder.configure(cfg);
    this.configured = true;
  }

  packet({ config, pts, data }) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (config) {
      this.configure(bytes);
      return;
    }
    if (!this.configured) this.configure(null);
    if (this.decoder.state !== 'configured') return;
    try {
      this.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: pts, data: bytes }));
    } catch (e) {
      console.warn(e);
    }
  }

  play(data) {
    try {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const frames = data.numberOfFrames;
      const channels = Math.min(2, data.numberOfChannels);
      const buf = this.ctx.createBuffer(2, frames, data.sampleRate);
      for (let c = 0; c < 2; c++) {
        const dest = new Float32Array(frames);
        data.copyTo(dest, { planeIndex: Math.min(c, channels - 1), format: 'f32-planar' });
        buf.copyToChannel(dest, c);
      }
      const now = this.ctx.currentTime;
      // keep ~60 ms of buffer; resync if we drifted too far
      if (this.nextTime < now + 0.02 || this.nextTime > now + 0.3) this.nextTime = now + 0.06;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.gain);
      src.start(this.nextTime);
      this.nextTime += buf.duration;
    } catch (e) {
      console.warn('audio play', e);
    } finally {
      data.close();
    }
  }

  close() {
    try {
      if (this.decoder) this.decoder.close();
    } catch {
      /* ignore */
    }
    this.ctx.close().catch(() => {});
  }
}
