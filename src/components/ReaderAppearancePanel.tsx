import type { PreferenceScope, ReaderPreferences, ReaderTheme, TextAlignment } from '../types';
import { Icon } from './Icon';

interface ReaderAppearancePanelProps {
  preferences: ReaderPreferences;
  scope: PreferenceScope;
  hasBookOverrides: boolean;
  onScopeChange: (scope: PreferenceScope) => void;
  onChange: <K extends keyof ReaderPreferences>(key: K, value: ReaderPreferences[K]) => void;
  onResetBook: () => void;
}

const fonts = [
  { label: 'Serif clàssica', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Serif de sistema', value: 'Iowan Old Style, Palatino Linotype, serif' },
  { label: 'Sans serif', value: 'Inter, system-ui, sans-serif' },
  { label: 'Humanista', value: 'Aptos, Segoe UI, system-ui, sans-serif' },
  { label: 'Monoespai', value: 'ui-monospace, SFMono-Regular, Consolas, monospace' }
];

const translationLanguages = [
  ['ca', 'Català'],
  ['es', 'Castellà'],
  ['en', 'Anglès'],
  ['fr', 'Francès'],
  ['de', 'Alemany'],
  ['it', 'Italià'],
  ['pt', 'Portuguès']
] as const;

export function ReaderAppearancePanel({
  preferences,
  scope,
  hasBookOverrides,
  onScopeChange,
  onChange,
  onResetBook
}: ReaderAppearancePanelProps) {
  return (
    <div className="reader-panel-content">
      <div className="scope-switch">
        <span>Aplica els canvis a</span>
        <div className="segmented-control segmented-control--wide">
          <button className={scope === 'global' ? 'is-active' : ''} type="button" onClick={() => onScopeChange('global')}>Tots els llibres</button>
          <button className={scope === 'book' ? 'is-active' : ''} type="button" onClick={() => onScopeChange('book')}>Aquest llibre</button>
        </div>
      </div>

      <label className="range-field">
        <span><strong>Mida de la lletra</strong><output>{preferences.fontSize}%</output></span>
        <input type="range" min="70" max="190" step="5" value={preferences.fontSize} onChange={(event) => onChange('fontSize', Number(event.target.value))} />
      </label>

      <label className="field">
        <span>Tipografia</span>
        <select value={preferences.fontFamily} onChange={(event) => onChange('fontFamily', event.target.value)}>
          {fonts.map((font) => <option key={font.value} value={font.value}>{font.label}</option>)}
        </select>
      </label>

      <label className="range-field">
        <span><strong>Interlineat</strong><output>{preferences.lineHeight.toFixed(2)}</output></span>
        <input type="range" min="1.15" max="2.3" step="0.05" value={preferences.lineHeight} onChange={(event) => onChange('lineHeight', Number(event.target.value))} />
      </label>

      <label className="range-field">
        <span><strong>Marges laterals</strong><output>{preferences.margin}px</output></span>
        <input type="range" min="0" max="96" step="4" value={preferences.margin} onChange={(event) => onChange('margin', Number(event.target.value))} />
      </label>

      <fieldset className="control-group">
        <legend>Alineació</legend>
        <div className="segmented-control segmented-control--wide">
          {([
            ['start', 'Esquerra'],
            ['justify', 'Justificat'],
            ['center', 'Centrat'],
            ['end', 'Dreta']
          ] as [TextAlignment, string][]).map(([value, label]) => (
            <button key={value} className={preferences.textAlign === value ? 'is-active' : ''} type="button" onClick={() => onChange('textAlign', value)}>{label}</button>
          ))}
        </div>
      </fieldset>

      <fieldset className="control-group">
        <legend>Tema</legend>
        <div className="theme-grid">
          {([
            ['light', 'Clar'],
            ['sepia', 'Sèpia'],
            ['dark', 'Fosc']
          ] as [ReaderTheme, string][]).map(([value, label]) => (
            <button key={value} className={`theme-choice theme-choice--${value}${preferences.theme === value ? ' is-active' : ''}`} type="button" onClick={() => onChange('theme', value)}>
              <span>Aa</span><strong>{label}</strong>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="control-group">
        <legend>Desplaçament</legend>
        <div className="flow-options">
          <button className={preferences.flow === 'paginated' ? 'is-active' : ''} type="button" onClick={() => onChange('flow', 'paginated')}>
            <Icon name="book" /> <span><strong>Paginat</strong><small>Pàgines laterals</small></span>
          </button>
          <button className={preferences.flow === 'scrolled' ? 'is-active' : ''} type="button" onClick={() => onChange('flow', 'scrolled')}>
            <Icon name="list" /> <span><strong>Vertical continu</strong><small>Desplaçament cap avall</small></span>
          </button>
        </div>
      </fieldset>

      <label className="field">
        <span>Idioma de traducció</span>
        <select
          value={preferences.translationLanguage}
          onChange={(event) => onChange('translationLanguage', event.target.value)}
        >
          {translationLanguages.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <small className="help-text">S’utilitza quan prems «Tradueix» després de seleccionar text.</small>
      </label>

      {scope === 'book' && hasBookOverrides ? (
        <button className="button button--ghost danger" type="button" onClick={onResetBook}>Restaura la configuració global</button>
      ) : null}
    </div>
  );
}
