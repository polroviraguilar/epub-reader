import type { ReaderPreferences } from '../types';
import { Icon } from './Icon';
import { ProgressBar } from './ProgressBar';

interface ReaderVoicePanelProps {
  preferences: ReaderPreferences;
  voices: SpeechSynthesisVoice[];
  state: 'idle' | 'playing' | 'paused';
  progress: number;
  supported: boolean;
  onPlayPause: () => void;
  onStop: () => void;
  onChange: <K extends keyof ReaderPreferences>(key: K, value: ReaderPreferences[K]) => void;
}

export function ReaderVoicePanel({
  preferences,
  voices,
  state,
  progress,
  supported,
  onPlayPause,
  onStop,
  onChange
}: ReaderVoicePanelProps) {
  if (!supported) {
    return <div className="reader-panel-content empty-compact"><Icon name="warning" size={30} /><p>Aquest navegador no ofereix l’API de lectura en veu alta.</p></div>;
  }

  return (
    <div className="reader-panel-content">
      <div className="voice-transport">
        <button className="round-button round-button--primary" type="button" onClick={onPlayPause} aria-label={state === 'playing' ? 'Pausa' : 'Reprodueix'}>
          <Icon name={state === 'playing' ? 'pause' : 'play'} size={25} />
        </button>
        <button className="round-button" type="button" onClick={onStop} aria-label="Atura"><Icon name="stop" /></button>
        <div><strong>{state === 'playing' ? 'Llegint' : state === 'paused' ? 'En pausa' : 'Preparat'}</strong><small>Capítol actual</small></div>
      </div>
      <ProgressBar value={progress} label={`${Math.round(progress * 100)}% del capítol`} />

      <label className="field">
        <span>Veu</span>
        <select value={preferences.ttsVoiceURI} onChange={(event) => onChange('ttsVoiceURI', event.target.value)}>
          <option value="">Veu predeterminada del sistema</option>
          {voices.map((voice) => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} · {voice.lang}</option>)}
        </select>
      </label>

      <label className="range-field">
        <span><strong>Velocitat</strong><output>{preferences.ttsRate.toFixed(1)}×</output></span>
        <input
  type="range"
  min="0.5"
  max="5"
  step="0.1"
  value={preferences.ttsRate}
  onChange={(event) =>
    onChange(
      'ttsRate',
      Number(event.target.value)
    )
  }
/>
      </label>
      <label className="range-field">
        <span><strong>Volum</strong><output>{Math.round(preferences.ttsVolume * 100)}%</output></span>
        <input type="range" min="0" max="1" step="0.05" value={preferences.ttsVolume} onChange={(event) => onChange('ttsVolume', Number(event.target.value))} />
      </label>
      <label className="range-field">
        <span><strong>To</strong><output>{preferences.ttsPitch.toFixed(1)}</output></span>
        <input type="range" min="0.5" max="2" step="0.1" value={preferences.ttsPitch} onChange={(event) => onChange('ttsPitch', Number(event.target.value))} />
      </label>

      <label className="toggle-row">
        <span><strong>Cursor de lectura</strong><small>Ressalta i manté visible el fragment actual</small></span>
        <input type="checkbox" checked={preferences.cursorEnabled} onChange={(event) => onChange('cursorEnabled', event.target.checked)} />
      </label>

      <fieldset className="control-group" disabled={!preferences.cursorEnabled}>
        <legend>Què cal ressaltar</legend>
        <div className="segmented-control segmented-control--wide">
          <button className={preferences.cursorGranularity === 'word' ? 'is-active' : ''} type="button" onClick={() => onChange('cursorGranularity', 'word')}>Paraula</button>
          <button className={preferences.cursorGranularity === 'sentence' ? 'is-active' : ''} type="button" onClick={() => onChange('cursorGranularity', 'sentence')}>Frase</button>
          <button className={preferences.cursorGranularity === 'paragraph' ? 'is-active' : ''} type="button" onClick={() => onChange('cursorGranularity', 'paragraph')}>Paràgraf</button>
        </div>
      </fieldset>
      <p className="help-text">La precisió del ressaltat per paraula depèn dels esdeveniments que ofereixi la veu del navegador.</p>
    </div>
  );
}
