'use client';

// Check-settings form (shared by the confirm step and re-check flow).

import { useEffect, useId, useRef, useState } from 'react';
import type { Settings } from '@/lib/types';
import { SETTING_LIMITS as LIM } from '@/lib/types';
import { PAPER_PRESETS, SHOP_PRESETS, TAC_CHOICES, DPI_CHOICES, SCALE_CHOICES, presetLabel } from '@/lib/presets';
import { L, type Locale } from '@/lib/i18n';

interface Props {
  settings: Settings;
  // active language: the labels come from L(), the prop makes a switch re-render
  locale?: Locale;
  onChange: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}

// Numeric input that keeps an editable string draft, so the field can be cleared
// (empty) while editing instead of snapping to 0.
//
// Only a finite value inside [min, max] is ever committed: while typing, an
// out-of-range draft (the "0" on the way to "0.5", a pasted 1e999) stays in
// the field but leaves the setting untouched; on blur the value is clamped
// into range. A 0 / negative / infinite scale or size must never reach the
// geometry maths.
function NumberField({
  id, value, onCommit, min, max, step, label,
}: {
  id?: string; value: number; onCommit: (v: number) => void;
  min: number; max: number; step?: number; label?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const focused = useRef(false);
  // sync from outside (e.g. "Use detected settings") only when not being edited
  useEffect(() => { if (!focused.current) setDraft(String(value)); }, [value]);
  const parse = (s: string): number | null => {
    if (s.trim() === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };
  return (
    <input
      id={id} aria-label={label}
      type="number" inputMode="decimal" value={draft} min={min} max={max} step={step}
      onFocus={(e) => { focused.current = true; e.currentTarget.select(); }}
      onChange={(e) => {
        const s = e.target.value;
        setDraft(s);
        const n = parse(s);
        if (n !== null && n >= min && n <= max) onCommit(n);
      }}
      onBlur={() => {
        focused.current = false;
        const n = parse(draft);
        if (n === null) { setDraft(String(value)); return; }
        const clamped = Math.min(max, Math.max(min, n));
        onCommit(clamped);
        setDraft(String(clamped));
      }}
    />
  );
}

export default function SettingsForm({ settings, onChange: set }: Props) {
  const BLEED_CHOICES = [0, 2, 3, 5, 10];
  // every control is tied to its visible label (htmlFor / id)
  const uid = useId();
  const fid = (name: string) => `${uid}-${name}`;
  // "Custom" is a sticky, explicit mode: once chosen it stays even if the value
  // happens to equal a preset. It also turns on for any non-preset value.
  const [tacCustom, setTacCustom] = useState(false);
  const [dpiCustom, setDpiCustom] = useState(false);
  const [bleedCustom, setBleedCustom] = useState(false);
  const [scaleCustom, setScaleCustom] = useState(false);
  const showTacCustom = tacCustom || !TAC_CHOICES.includes(settings.tacLimit);
  const showDpiCustom = dpiCustom || !DPI_CHOICES.includes(settings.minDpi);
  const showBleedCustom = bleedCustom || !BLEED_CHOICES.includes(settings.bleedMm);
  const showScaleCustom = scaleCustom || !SCALE_CHOICES.includes(settings.scale);
  const fmtScale = (v: number) => (v === 1 ? L('1:1 (full size)', '1:1 (原寸)') : `1:${v}`);

  // Shop preset: one pick fills bleed / ink limit / resolution / RGB policy.
  // The selection stays shown only while every applied value still matches, so
  // manually tweaking a field naturally reverts the select to "manual".
  const [shopId, setShopId] = useState('');
  const activeShop = SHOP_PRESETS.find((p) => p.id === shopId);
  const shopStillMatches = !!activeShop &&
    Object.entries(activeShop.apply).every(([k, v]) => settings[k as keyof Settings] === v);

  return (
    <>
      <div className="formRow">
        <label htmlFor={fid('shop')}>{L('Shop preset', '印刷所プリセット')}<span className="hint">{L('Published guideline values — confirm with your shop', '各社が公開している入稿ガイドの値です — 印刷所にご確認ください')}</span></label>
        <select
          id={fid('shop')}
          value={shopStillMatches ? shopId : ''}
          onChange={(e) => {
            const p = SHOP_PRESETS.find((x) => x.id === e.target.value);
            setShopId(p?.id ?? '');
            if (!p) return;
            for (const [k, v] of Object.entries(p.apply)) set(k as keyof Settings, v as never);
            // presets pick concrete values, so drop any sticky Custom… modes
            setTacCustom(false); setDpiCustom(false); setBleedCustom(false);
          }}>
          <option value="">{L('None (manual)', 'なし (手動)')}</option>
          {SHOP_PRESETS.map((p) => <option key={p.id} value={p.id}>{presetLabel(p)}</option>)}
        </select>
      </div>
      <div className="formRow">
        <label htmlFor={fid('paper')}>{L('Finished size', '仕上がりサイズ')}</label>
        <select
          id={fid('paper')}
          value={settings.paperId}
          onChange={(e) => {
            const id = e.target.value;
            set('paperId', id);
            // default the orientation to the preset's natural shape (so e.g.
            // "Business card JP (91×55)" lands as landscape, matching its label)
            const p = PAPER_PRESETS.find((q) => q.id === id);
            if (p && id !== 'custom') set('landscape', p.wMm > p.hMm);
          }}>
          {PAPER_PRESETS.map((p) => <option key={p.id} value={p.id}>{presetLabel(p)}</option>)}
        </select>
      </div>
      {settings.paperId === 'custom' && (
        <div className="formRow">
          <label htmlFor={fid('w')}>{L('Custom size (mm)', 'カスタムサイズ (mm)')}</label>
          <span className="inline">
            <NumberField id={fid('w')} label={L('Custom width (mm)', 'カスタムサイズの幅 (mm)')} value={settings.customWmm}
              min={LIM.customWmm[0]} max={LIM.customWmm[1]} onCommit={(v) => set('customWmm', v)} />
            <span aria-hidden="true">×</span>
            <NumberField label={L('Custom height (mm)', 'カスタムサイズの高さ (mm)')} value={settings.customHmm}
              min={LIM.customHmm[0]} max={LIM.customHmm[1]} onCommit={(v) => set('customHmm', v)} />
          </span>
        </div>
      )}
      <div className="formRow">
        <label htmlFor={fid('orient')}>{L('Orientation', '向き')}</label>
        <select id={fid('orient')} value={settings.landscape ? 'l' : 'p'} onChange={(e) => set('landscape', e.target.value === 'l')}>
          <option value="p">{L('Portrait', '縦')}</option>
          <option value="l">{L('Landscape', '横')}</option>
        </select>
      </div>
      <div className="formRow">
        <label htmlFor={fid('scale')}>{L('Design scale', '縮尺')}<span className="hint">{L('For reduced-scale large-format data', '縮小して作成した大判データ向け')}</span></label>
        <select
          id={fid('scale')}
          value={showScaleCustom ? 'custom' : String(settings.scale)}
          onChange={(e) => {
            if (e.target.value === 'custom') setScaleCustom(true);
            else { setScaleCustom(false); set('scale', +e.target.value); }
          }}>
          {SCALE_CHOICES.map((v) => <option key={v} value={v}>{fmtScale(v)}</option>)}
          <option value="custom">{L('Custom…', 'カスタム…')}</option>
        </select>
      </div>
      {showScaleCustom && (
        <div className="formRow">
          <label htmlFor={fid('scaleN')}>{L('Custom scale (1 : N)', 'カスタム縮尺 (1 : N)')}</label>
          <span className="inline">
            1 :
            <NumberField id={fid('scaleN')} value={settings.scale}
              min={LIM.scale[0]} max={LIM.scale[1]} step={0.1} onCommit={(v) => set('scale', v)} />
          </span>
        </div>
      )}
      <div className="formRow">
        <label htmlFor={fid('bleed')}>{L('Bleed', '塗り足し')}<span className="hint">{L('Usually 3mm', '通常は3mm')}</span></label>
        <select
          id={fid('bleed')}
          value={showBleedCustom ? 'custom' : String(settings.bleedMm)}
          onChange={(e) => {
            if (e.target.value === 'custom') setBleedCustom(true);
            else { setBleedCustom(false); set('bleedMm', +e.target.value); }
          }}>
          {BLEED_CHOICES.map((v) => <option key={v} value={v}>{v}mm</option>)}
          <option value="custom">{L('Custom…', 'カスタム…')}</option>
        </select>
      </div>
      {showBleedCustom && (
        <div className="formRow">
          <label htmlFor={fid('bleedN')}>{L('Custom bleed (mm)', 'カスタム塗り足し (mm)')}</label>
          <span className="inline">
            <NumberField id={fid('bleedN')} value={settings.bleedMm}
              min={LIM.bleedMm[0]} max={LIM.bleedMm[1]} step={0.5} onCommit={(v) => set('bleedMm', v)} />
            mm
          </span>
        </div>
      )}
      <div className="formRow">
        <label htmlFor={fid('tac')}>{L('Total ink limit', 'インキ上限')}<span className="hint">{L('Coated ~300% / uncoated ~250%', 'コート紙 約300% / 上質紙 約250%')}</span></label>
        <select
          id={fid('tac')}
          value={showTacCustom ? 'custom' : String(settings.tacLimit)}
          onChange={(e) => {
            if (e.target.value === 'custom') setTacCustom(true);
            else { setTacCustom(false); set('tacLimit', +e.target.value); }
          }}>
          {TAC_CHOICES.map((v) => <option key={v} value={v}>{v}%</option>)}
          <option value="custom">{L('Custom…', 'カスタム…')}</option>
        </select>
      </div>
      {showTacCustom && (
        <div className="formRow">
          <label htmlFor={fid('tacN')}>{L('Custom ink limit (%)', 'カスタムインキ上限 (%)')}</label>
          <span className="inline">
            <NumberField id={fid('tacN')} value={settings.tacLimit}
              min={LIM.tacLimit[0]} max={LIM.tacLimit[1]} step={1} onCommit={(v) => set('tacLimit', v)} />
            %
          </span>
        </div>
      )}
      <div className="formRow">
        <label htmlFor={fid('dpi')}>{L('Required resolution', '必要解像度')}<span className="hint">{L('Color/gray: 300–350dpi', 'カラー / グレー: 300〜350dpi')}</span></label>
        <select
          id={fid('dpi')}
          value={showDpiCustom ? 'custom' : String(settings.minDpi)}
          onChange={(e) => {
            if (e.target.value === 'custom') setDpiCustom(true);
            else { setDpiCustom(false); set('minDpi', +e.target.value); }
          }}>
          {DPI_CHOICES.map((v) => <option key={v} value={v}>{v}dpi</option>)}
          <option value="custom">{L('Custom…', 'カスタム…')}</option>
        </select>
      </div>
      {showDpiCustom && (
        <div className="formRow">
          <label htmlFor={fid('dpiN')}>{L('Custom resolution (dpi)', 'カスタム解像度 (dpi)')}</label>
          <span className="inline">
            <NumberField id={fid('dpiN')} value={settings.minDpi}
              min={LIM.minDpi[0]} max={LIM.minDpi[1]} step={1} onCommit={(v) => set('minDpi', v)} />
            dpi
          </span>
        </div>
      )}
      <div className="formRow">
        <label htmlFor={fid('rgb')}>{L('RGB handling', 'RGB の扱い')}</label>
        <select id={fid('rgb')} value={settings.requireCmyk ? 'e' : 'w'} onChange={(e) => set('requireCmyk', e.target.value === 'e')}>
          <option value="e">{L('Treat as error (CMYK required)', 'エラーにする (CMYK 必須)')}</option>
          <option value="w">{L('Warn only (RGB allowed)', '注意のみ (RGB を許容)')}</option>
        </select>
      </div>
    </>
  );
}
