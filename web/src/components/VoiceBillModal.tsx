import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import {
  VOICE_LANGUAGES,
  useVoiceInput,
  type VoiceLangCode,
} from '../hooks/useVoiceInput';
import type { Customer, Item } from '../types/models';
import {
  parseVoiceBill,
  type ParsedVoiceBill,
  type ParsedVoiceItem,
} from '../utils/voiceBillParser';
import { Button, Modal } from './UI';

const LANG_TO_VOICE: Record<string, VoiceLangCode> = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN',
  mr: 'mr-IN',
  te: 'te-IN',
};

type Props = {
  open: boolean;
  onClose: () => void;
  catalog: Item[];
  customers: Customer[];
  showTableOption?: boolean;
  onApply: (parsed: ParsedVoiceBill) => void;
};

export function VoiceBillModal({
  open,
  onClose,
  catalog,
  customers,
  showTableOption,
  onApply,
}: Props) {
  const { lang } = useLanguage();
  const [voiceLang, setVoiceLang] = useState<VoiceLangCode>(
    () => LANG_TO_VOICE[lang] ?? 'en-IN',
  );
  const [transcript, setTranscript] = useState('');
  const [items, setItems] = useState<ParsedVoiceItem[]>([]);
  const [customerName, setCustomerName] = useState<string | null>(null);
  const [matchedCustomer, setMatchedCustomer] = useState<Customer | null>(null);
  const [discountPct, setDiscountPct] = useState<string | null>(null);
  const [tableNo, setTableNo] = useState<string | null>(null);

  const handleFinalText = useCallback((chunk: string) => {
    const clean = chunk.trim();
    if (!clean) return;
    setTranscript(prev => (prev.trim() ? `${prev.trim()}, ${clean}` : clean));
  }, []);

  const {
    listening,
    interimText,
    error,
    start,
    stop,
    clearError,
  } = useVoiceInput(handleFinalText);

  useEffect(() => {
    if (!open) {
      stop();
      clearError();
    }
  }, [open, stop, clearError]);

  useEffect(() => {
    if (!transcript.trim()) {
      setItems([]);
      setCustomerName(null);
      setMatchedCustomer(null);
      setDiscountPct(null);
      setTableNo(null);
      return;
    }
    const parsed = parseVoiceBill(transcript, catalog, customers);
    setItems(parsed.items);
    setCustomerName(parsed.customerName);
    setMatchedCustomer(parsed.matchedCustomer);
    setDiscountPct(parsed.discountPct);
    setTableNo(parsed.tableNo);
  }, [transcript, catalog, customers]);

  function toggleMic() {
    if (listening) {
      stop();
    } else {
      start(voiceLang);
    }
  }

  function updateDraftItem(index: number, patch: Partial<ParsedVoiceItem>) {
    setItems(prev => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  function removeDraftItem(index: number) {
    setItems(prev => prev.filter((_, i) => i !== index));
  }

  function handleClear() {
    setTranscript('');
    clearError();
  }

  function handleApply() {
    if (listening) stop();
    onApply({
      customerName,
      matchedCustomer,
      discountPct,
      tableNo,
      items,
    });
    setTranscript('');
    onClose();
  }

  const hasAnything =
    items.length > 0 || !!customerName || !!discountPct || !!tableNo;

  return (
    <Modal open={open} title="🎙️ Voice Billing" onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="row spread" style={{ gap: 8 }}>
          <span className="muted" style={{ fontSize: 12 }}>
            Speak items, qty &amp; rate
          </span>
          <select
            className="input"
            value={voiceLang}
            onChange={e => setVoiceLang(e.target.value as VoiceLangCode)}
            disabled={listening}
            style={{ width: 'auto', height: 34, padding: '0 10px', fontSize: 12 }}
          >
            {VOICE_LANGUAGES.map(l => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        <div
          style={{
            background: 'var(--surface-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            padding: '16px 12px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 10,
          }}
        >
          <div className="voice-mic-wrap">
            {listening ? <span className="voice-mic-pulse" /> : null}
            <button
              type="button"
              onClick={toggleMic}
              className={`voice-mic-btn ${listening ? 'listening' : ''}`}
              aria-label={listening ? 'Stop listening' : 'Start listening'}
            >
              {listening ? '⏹' : '🎙️'}
            </button>
          </div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>
            {listening
              ? interimText
                ? `“${interimText}”`
                : 'Listening… tap to stop'
              : 'Tap mic to speak'}
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            Try: “Customer Ramesh, 2 sugar 45, 1 milk 30{showTableOption ? ', table 4' : ''}”
          </div>
        </div>

        {error ? (
          <div className="field-error" style={{ textAlign: 'center' }}>
            {error}
          </div>
        ) : null}

        <div>
          <div className="row spread" style={{ marginBottom: 4 }}>
            <label className="field-label" style={{ marginBottom: 0 }}>
              Heard text (you can edit)
            </label>
            {transcript ? (
              <button
                type="button"
                onClick={handleClear}
                className="btn btn-ghost btn-sm"
                style={{ border: 'none', padding: '0 6px', height: 24, fontSize: 12 }}
              >
                Clear
              </button>
            ) : null}
          </div>
          <textarea
            className="input"
            rows={2}
            value={transcript}
            onChange={e => setTranscript(e.target.value)}
            placeholder="e.g. 2 kilo sugar 45, 1 milk 30, customer Ramesh"
            style={{ height: 'auto', padding: 10, fontSize: 13, resize: 'vertical' }}
          />
        </div>

        {hasAnything ? (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: 10,
              background: 'var(--surface-2)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="row spread" style={{ flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 12, color: 'var(--success)' }}>
                ✓ Ready to add
              </strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {customerName ? (
                  <span className="badge badge-primary">
                    Customer: {customerName}
                  </span>
                ) : null}
                {discountPct ? (
                  <span className="badge badge-primary">
                    Disc: {discountPct}%
                  </span>
                ) : null}
                {showTableOption && tableNo ? (
                  <span className="badge badge-primary">Table: {tableNo}</span>
                ) : null}
              </div>
            </div>

            {matchedCustomer?.is_frozen ? (
              <div className="field-error" style={{ fontSize: 12 }}>
                Warning: {matchedCustomer.customer_name} is FROZEN and cannot be billed.
              </div>
            ) : null}

            {items.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
                {items.map((it, idx) => (
                  <div
                    key={`${it.item_name}-${idx}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.6fr 0.7fr 0.8fr auto',
                      gap: 6,
                      alignItems: 'center',
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-sm)',
                      padding: 6,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <input
                        className="input"
                        value={it.item_name}
                        onChange={e =>
                          updateDraftItem(idx, {
                            item_name: e.target.value,
                            item_id: null,
                            matchedFromCatalog: false,
                          })
                        }
                        style={{ height: 32, padding: '0 8px', fontSize: 12 }}
                      />
                      {it.matchedFromCatalog ? (
                        <div style={{ fontSize: 11, color: 'var(--success)', marginTop: 2 }}>
                          Matched saved item
                        </div>
                      ) : null}
                    </div>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={it.qty}
                      placeholder="Qty"
                      onChange={e => updateDraftItem(idx, { qty: e.target.value })}
                      style={{ height: 32, padding: '0 6px', fontSize: 12 }}
                    />
                    <input
                      className="input"
                      inputMode="decimal"
                      value={it.rate}
                      placeholder="Rate"
                      onChange={e => updateDraftItem(idx, { rate: e.target.value })}
                      style={{
                        height: 32,
                        padding: '0 6px',
                        fontSize: 12,
                        borderColor: !it.rate ? 'var(--warning)' : undefined,
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => removeDraftItem(idx)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--danger)',
                        cursor: 'pointer',
                        padding: '0 4px',
                        fontSize: 14,
                      }}
                      aria-label="Remove item"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <Button title="Cancel" variant="ghost" small onClick={onClose} />
          <Button
            title={`Add to Bill${items.length ? ` (${items.length})` : ''}`}
            small
            disabled={!hasAnything}
            onClick={handleApply}
          />
        </div>
      </div>
    </Modal>
  );
}
