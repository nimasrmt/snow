

let audio: AudioContext | null = null;

export function playTone(freq: number,type: OscillatorType='triangle'){
  if(!audio || audio.state!=='running')return;
  const o=audio.createOscillator(), g=audio.createGain(), now=audio.currentTime;
  o.type=type;o.frequency.setValueAtTime(freq,now);o.frequency.exponentialRampToValueAtTime(freq*.58,now+.14);
  g.gain.setValueAtTime(.045,now);g.gain.exponentialRampToValueAtTime(.001,now+.15);
  o.connect(g);g.connect(audio.destination);o.start(now);o.stop(now+.16);
}

export function resumeAudio() {
  if (!audio && window.AudioContext) audio = new AudioContext();
  if (audio?.state === 'suspended') void audio.resume().catch(() => undefined);
}
