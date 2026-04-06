// State
const state = {
  osc1Type: 'sawtooth',
  osc2Type: 'square',
  osc2Detune: 10, // cents
  cutoff: 2000, // Hz
  resonance: 1,
  attack: 0.1,
  decay: 0.2,
  sustain: 0.5,
  release: 0.5,
  envToPitch: 0, // cents
  envToFilter: 2000, // Hz
  volume: 0.5,
  octave: 3
};

// Audio Context
let audioCtx;
let masterGain;

function initAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  masterGain = audioCtx.createGain();
  masterGain.connect(audioCtx.destination);
  masterGain.gain.value = state.volume;
}

// Active notes
const activeNotes = {};

function playNote(noteIndex) {
  if (!audioCtx) initAudio();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  if (activeNotes[noteIndex]) return; // Already playing

  const midiNote = 48 + noteIndex + (state.octave - 3) * 12;
  const freq = 440 * Math.pow(2, (midiNote - 69) / 12);

  const osc1 = audioCtx.createOscillator();
  const osc2 = audioCtx.createOscillator();
  const filter = audioCtx.createBiquadFilter();
  const vca = audioCtx.createGain();

  osc1.type = state.osc1Type;
  osc2.type = state.osc2Type;
  
  osc1.frequency.value = freq;
  osc2.frequency.value = freq;
  osc2.detune.value = state.osc2Detune;

  filter.type = 'lowpass';
  filter.Q.value = state.resonance;

  osc1.connect(filter);
  osc2.connect(filter);
  filter.connect(vca);
  vca.connect(masterGain);

  const now = audioCtx.currentTime;

  // VCA Envelope
  vca.gain.setValueAtTime(0, now);
  vca.gain.linearRampToValueAtTime(1, now + state.attack);
  vca.gain.linearRampToValueAtTime(state.sustain, now + state.attack + state.decay);

  // Filter Envelope
  filter.frequency.setValueAtTime(state.cutoff, now);
  if (state.envToFilter !== 0) {
    const peakFreq = Math.max(0, Math.min(20000, state.cutoff + state.envToFilter));
    const sustainFreq = Math.max(0, Math.min(20000, state.cutoff + state.envToFilter * state.sustain));
    filter.frequency.linearRampToValueAtTime(peakFreq, now + state.attack);
    filter.frequency.linearRampToValueAtTime(sustainFreq, now + state.attack + state.decay);
  }

  // Pitch Envelope
  osc1.detune.setValueAtTime(0, now);
  osc2.detune.setValueAtTime(state.osc2Detune, now);
  if (state.envToPitch !== 0) {
    osc1.detune.linearRampToValueAtTime(state.envToPitch, now + state.attack);
    osc1.detune.linearRampToValueAtTime(state.envToPitch * state.sustain, now + state.attack + state.decay);
    
    osc2.detune.linearRampToValueAtTime(state.osc2Detune + state.envToPitch, now + state.attack);
    osc2.detune.linearRampToValueAtTime(state.osc2Detune + state.envToPitch * state.sustain, now + state.attack + state.decay);
  }

  osc1.start(now);
  osc2.start(now);

  activeNotes[noteIndex] = { osc1, osc2, filter, vca };
  draw(); // Update UI to show playing keys
}

function releaseNote(noteIndex) {
  const note = activeNotes[noteIndex];
  if (!note) return;

  const now = audioCtx.currentTime;
  
  const releaseParam = (param, target) => {
    if (param.cancelAndHoldAtTime) {
      param.cancelAndHoldAtTime(now);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
    param.linearRampToValueAtTime(target, now + state.release);
  };

  releaseParam(note.vca.gain, 0);
  releaseParam(note.filter.frequency, state.cutoff);
  releaseParam(note.osc1.detune, 0);
  releaseParam(note.osc2.detune, state.osc2Detune);

  note.osc1.stop(now + state.release);
  note.osc2.stop(now + state.release);

  delete activeNotes[noteIndex];
  draw(); // Update UI
}

// UI Setup
const canvas = document.getElementById('synth-canvas');
const ctx = canvas.getContext('2d');

const knobs = [
  { id: 'detune', label: 'Osc2 Detune', min: -1200, max: 1200, value: state.osc2Detune, format: v => Math.round(v) + 'c' },
  { id: 'cutoff', label: 'Cutoff', min: 20, max: 20000, value: state.cutoff, log: true, format: v => Math.round(v) + 'Hz' },
  { id: 'resonance', label: 'Resonance', min: 0.1, max: 20, value: state.resonance, format: v => v.toFixed(1) },
  { id: 'envToFilter', label: 'Env->Filter', min: -10000, max: 10000, value: state.envToFilter, format: v => Math.round(v) + 'Hz' },
  { id: 'envToPitch', label: 'Env->Pitch', min: -1200, max: 1200, value: state.envToPitch, format: v => Math.round(v) + 'c' },
  { id: 'attack', label: 'Attack', min: 0.01, max: 5, value: state.attack, format: v => v.toFixed(2) + 's' },
  { id: 'decay', label: 'Decay', min: 0.01, max: 5, value: state.decay, format: v => v.toFixed(2) + 's' },
  { id: 'sustain', label: 'Sustain', min: 0, max: 1, value: state.sustain, format: v => v.toFixed(2) },
  { id: 'release', label: 'Release', min: 0.01, max: 5, value: state.release, format: v => v.toFixed(2) + 's' },
  { id: 'volume', label: 'Volume', min: 0, max: 1, value: state.volume, format: v => Math.round(v * 100) + '%' }
];

const buttons = [
  { label: '- Oct', w: 80, h: 40, action: () => { state.octave = Math.max(1, state.octave - 1); } },
  { label: '+ Oct', w: 80, h: 40, action: () => { state.octave = Math.min(7, state.octave + 1); } }
];

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  draw();
}
window.addEventListener('resize', resize);

function getNormalizedValue(knob) {
  if (knob.log) {
    return Math.log(knob.value / knob.min) / Math.log(knob.max / knob.min);
  }
  return (knob.value - knob.min) / (knob.max - knob.min);
}

function setNormalizedValue(knob, norm) {
  if (knob.log) {
    knob.value = knob.min * Math.pow(knob.max / knob.min, norm);
  } else {
    knob.value = knob.min + norm * (knob.max - knob.min);
  }
}

function updateStateFromKnobs() {
  knobs.forEach(k => {
    state[k.id] = k.value;
  });
  if (masterGain) {
    masterGain.gain.setTargetAtTime(state.volume, audioCtx.currentTime, 0.01);
  }
}

function draw() {
  ctx.fillStyle = '#1e1e2e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#cdd6f4';
  ctx.font = 'bold 36px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Subtractive Synthesizer', canvas.width / 2, 80);

  // Layout parameters
  const cols = 5;
  const rows = 2;
  const spacingX = Math.min(160, canvas.width / cols);
  const spacingY = 180;
  const startX = canvas.width / 2 - ((cols - 1) * spacingX) / 2;
  const startY = 200;

  knobs.forEach((knob, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    knob.x = startX + col * spacingX;
    knob.y = startY + row * spacingY;
    knob.radius = 45;

    // Draw knob background
    ctx.beginPath();
    ctx.arc(knob.x, knob.y, knob.radius, 0.75 * Math.PI, 2.25 * Math.PI);
    ctx.strokeStyle = '#313244';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Draw knob value
    const norm = getNormalizedValue(knob);
    const endAngle = 0.75 * Math.PI + norm * 1.5 * Math.PI;
    ctx.beginPath();
    ctx.arc(knob.x, knob.y, knob.radius, 0.75 * Math.PI, endAngle);
    ctx.strokeStyle = '#89b4fa';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Draw indicator line
    const indX = knob.x + Math.cos(endAngle) * (knob.radius - 8);
    const indY = knob.y + Math.sin(endAngle) * (knob.radius - 8);
    ctx.beginPath();
    ctx.moveTo(knob.x, knob.y);
    ctx.lineTo(indX, indY);
    ctx.strokeStyle = '#cdd6f4';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Draw label
    ctx.fillStyle = '#a6adc8';
    ctx.font = '14px Inter, sans-serif';
    ctx.fillText(knob.label, knob.x, knob.y + knob.radius + 24);

    // Draw value
    ctx.fillStyle = '#cdd6f4';
    ctx.font = 'bold 14px Inter, sans-serif';
    ctx.fillText(knob.format(knob.value), knob.x, knob.y + knob.radius + 44);
  });

  // Draw Octave Buttons
  buttons[0].x = canvas.width / 2 - 100;
  buttons[0].y = startY + rows * spacingY - 40;
  buttons[1].x = canvas.width / 2 + 20;
  buttons[1].y = startY + rows * spacingY - 40;

  buttons.forEach(b => {
    ctx.fillStyle = '#45475a';
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 8);
    ctx.fill();
    
    ctx.fillStyle = '#cdd6f4';
    ctx.font = 'bold 16px Inter, sans-serif';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 6);
  });

  // Draw current octave
  ctx.fillStyle = '#cdd6f4';
  ctx.font = '18px Inter, sans-serif';
  ctx.fillText(`Octave: ${state.octave}`, canvas.width / 2, startY + rows * spacingY - 60);
  
  // Draw instructions
  ctx.fillStyle = '#a6adc8';
  ctx.font = '16px Inter, sans-serif';
  ctx.fillText('Play with keyboard: Q W E R T Y U I O P (white keys) | 2 3 5 6 7 9 0 = (black keys)', canvas.width / 2, canvas.height - 60);
  
  // Draw active notes indicator
  const activeKeys = Object.keys(activeNotes);
  if (activeKeys.length > 0) {
    ctx.fillStyle = '#a6e3a1';
    ctx.font = 'bold 16px Inter, sans-serif';
    ctx.fillText(`Playing: ${activeKeys.length} note(s)`, canvas.width / 2, canvas.height - 30);
  }
}

let draggingKnob = null;
let startY = 0;
let startValue = 0;

canvas.addEventListener('mousedown', e => {
  initAudio(); // Initialize audio on first click
  if (audioCtx.state === 'suspended') audioCtx.resume();

  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;

  // Check buttons
  for (let b of buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      b.action();
      draw();
      return;
    }
  }

  // Check knobs
  for (let knob of knobs) {
    const dx = x - knob.x;
    const dy = y - knob.y;
    if (Math.sqrt(dx*dx + dy*dy) <= knob.radius + 10) { // slightly larger hit area
      draggingKnob = knob;
      startY = e.clientY;
      startValue = getNormalizedValue(knob);
      canvas.style.cursor = 'ns-resize';
      break;
    }
  }
});

window.addEventListener('mousemove', e => {
  if (draggingKnob) {
    const deltaY = startY - e.clientY;
    let norm = startValue + deltaY * 0.005; // sensitivity
    norm = Math.max(0, Math.min(1, norm));
    setNormalizedValue(draggingKnob, norm);
    updateStateFromKnobs();
    draw();
  }
});

window.addEventListener('mouseup', () => {
  if (draggingKnob) {
    draggingKnob = null;
    canvas.style.cursor = 'crosshair';
  }
});

const keyMap = {
  'q': 0,
  '2': 1,
  'w': 2,
  '3': 3,
  'e': 4,
  'r': 5,
  '5': 6,
  't': 7,
  '6': 8,
  'y': 9,
  '7': 10,
  'u': 11,
  'i': 12,
  '9': 13,
  'o': 14,
  '0': 15,
  'p': 16,
  '[': 17,
  '=': 18,
  ']': 19
};

window.addEventListener('keydown', e => {
  if (e.repeat) return;
  const key = e.key.toLowerCase();
  if (keyMap[key] !== undefined) {
    playNote(keyMap[key]);
  }
});

window.addEventListener('keyup', e => {
  const key = e.key.toLowerCase();
  if (keyMap[key] !== undefined) {
    releaseNote(keyMap[key]);
  }
});

// Initial setup
resize();
