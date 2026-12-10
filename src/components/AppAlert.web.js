import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert } from 'react-native';

const css = `
.su-alert { box-sizing:border-box; width:min(400px,calc(100vw - 40px)); max-height:calc(100dvh - 40px); margin:auto; padding:28px; border:1px solid rgba(255,255,255,.8); border-radius:28px; background:#fff; color:#243c34; box-shadow:0 24px 80px rgba(14,45,32,.2); font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; opacity:1; transform:translateY(0) scale(1); transition:opacity .16s ease,transform .2s cubic-bezier(.16,1,.3,1); }
.su-alert::backdrop { background:rgba(15,35,27,.36); backdrop-filter:blur(6px); }
.su-alert[data-closing=true] { opacity:0; transform:translateY(8px) scale(.97); }
@starting-style { .su-alert[open] { opacity:0; transform:translateY(12px) scale(.96); } }
.su-alert-header { display:flex; align-items:center; gap:12px; margin-bottom:18px; }
.su-alert-mark { display:grid; place-items:center; width:42px; height:42px; flex-shrink:0; border-radius:15px; color:#12814e; background:#e9f8ef; }
.su-alert h2 { margin:0; flex:1; font-size:20px; line-height:1.4; font-weight:650; letter-spacing:-.3px; }
.su-alert-close { display:grid; place-items:center; width:32px; height:32px; padding:0; border:0; border-radius:50%; color:#71857b; background:#f2f6f3; cursor:pointer; }
.su-alert-message { margin:0; color:#61736a; font-size:15px; line-height:1.8; white-space:pre-wrap; overflow-wrap:anywhere; }
.su-alert-actions { display:flex; gap:10px; margin-top:26px; flex-wrap:wrap; }
.su-alert-action { flex:1; min-width:90px; min-height:48px; padding:12px 16px; border:0; border-radius:15px; background:#148554; color:#fff; font-family:inherit; font-size:15px; font-weight:600; line-height:1.4; cursor:pointer; transition:background .15s ease,transform .15s ease; }
.su-alert-action[data-kind=cancel] { color:#51685d; background:#eff4f0; }
.su-alert-action[data-kind=destructive] { color:#fff; background:#c74a49; }
.su-alert-action:hover { filter:brightness(.96); }
.su-alert-action:active,.su-alert-close:active { transform:scale(.97); }
.su-alert button:focus-visible { outline:3px solid #80cda7; outline-offset:3px; }
@media(max-width:360px) { .su-alert { padding:22px; border-radius:24px; } }
@media(prefers-reduced-motion:reduce) { .su-alert,.su-alert-action { transition:none; } }
`;

export default function AppAlert() {
  const [queue, setQueue] = useState([]);
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef(null);
  const closingRef = useRef(false);
  const timerRef = useRef(null);
  const id = useId();
  const current = queue[0];

  useEffect(() => {
    const previous = Alert.alert;
    Alert.alert = (title, message, buttons, options) => {
      setQueue((items) => [...items, {
        title, message, options,
        buttons: buttons?.length ? buttons : [{ text: '知道了' }],
      }]);
    };
    return () => {
      Alert.alert = previous;
      clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (current && !dialogRef.current.open) {
      dialogRef.current.showModal();
      const initial = dialogRef.current.querySelector('[data-kind="cancel"]')
        || dialogRef.current.querySelector('.su-alert-action');
      initial?.focus();
    }
  }, [current]);

  const finish = (button, dismissed = false) => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160;
    timerRef.current = setTimeout(() => {
      dialogRef.current.close();
      setQueue((items) => items.slice(1));
      setClosing(false);
      closingRef.current = false;
      if (dismissed) current.options?.onDismiss?.();
      else button?.onPress?.();
    }, delay);
  };

  const dismiss = () => {
    if (current.options?.cancelable === false) return;
    const cancel = current.buttons.find((button) => button.style === 'cancel');
    finish(cancel, !cancel);
  };

  if (!current) return null;
  return createPortal(
    <>
      <style>{css}</style>
      <dialog ref={dialogRef} className="su-alert" data-closing={closing}
        aria-labelledby={`${id}-title`} aria-describedby={current.message ? `${id}-message` : undefined}
        onCancel={(event) => { event.preventDefault(); dismiss(); }}>
        <div className="su-alert-header">
          <span className="su-alert-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.1" />
            </svg>
          </span>
          <h2 id={`${id}-title`}>{current.title}</h2>
          {current.options?.cancelable !== false && <button className="su-alert-close" aria-label="关闭" onClick={dismiss}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m4 4 8 8M12 4l-8 8" /></svg>
          </button>}
        </div>
        {current.message && <p className="su-alert-message" id={`${id}-message`}>{current.message}</p>}
        <div className="su-alert-actions">
          {current.buttons.map((button, index) => <button key={index} className="su-alert-action"
            data-kind={button.style || 'default'} autoFocus={button.style === 'cancel' || current.buttons.length === 1}
            onClick={() => finish(button)}>{button.text || '确定'}</button>)}
        </div>
      </dialog>
    </>, document.body
  );
}
