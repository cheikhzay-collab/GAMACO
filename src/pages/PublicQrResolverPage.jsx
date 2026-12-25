// src/pages/PublicQrResolverPage.jsx
// Page publique rapide et mobile-first (/q/:code et /solve) :
// Salle d'attente devoir verrouillé, compte à rebours planifié, code PIN, et Micro-Solveur 3 étapes avec KaTeX.

import { useState, useEffect, useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  QrCode, Lock, Clock, KeyRound, Lightbulb, Compass, CheckCircle2,
  MessageCircle, HelpCircle, ExternalLink, ArrowRight, Loader2, ShieldAlert, BookOpen
} from 'lucide-react';
import { renderWithMath } from '../utils/mathRenderer';
import { fetchPublicQrPayload, submitQrConfusedFeedback } from '../services/qrService';
import { cleanWhatsAppDigits } from '../utils/qrEngine';

function formatCountdown(targetIso, nowMs) {
  const diff = Math.max(0, Date.parse(targetIso) - nowMs);
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return d > 0 ? `${d}j ${pad(h)}h ${pad(m)}m ${pad(s)}s` : `${pad(h)}h ${pad(m)}m ${pad(s)}s`;
}

function ProgressiveSectionCard({ item, progressiveReveal }) {
  const [stage, setStage] = useState(progressiveReveal ? 0 : 3);
  const stages = item?.stages || {};
  const hasSol = Boolean(stages.fullSolution && stages.fullSolution.trim());

  return (
    <div style={{
      background: 'var(--bg-card)',
      border: '1px solid var(--border)',
      borderRadius: '18px',
      padding: '1.15rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.85rem'
    }}>
      {(item.title || item.sectionTitle || item.points) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span style={{ fontWeight: 850, fontSize: '0.96rem', color: 'var(--violet)' }}>
            {item.sectionTitle || item.title}
          </span>
          {item.points && (
            <span style={{
              fontSize: '0.74rem', fontWeight: 800, padding: '0.2rem 0.6rem',
              borderRadius: '99px', background: 'rgba(245, 158, 11, 0.14)', color: '#d97706'
            }}>
              {item.points}
            </span>
          )}
        </div>
      )}

      {item.statement && (
        <div style={{ fontSize: '0.94rem', lineHeight: 1.7, color: 'var(--text-main)' }}>
          {renderWithMath(item.statement)}
        </div>
      )}

      {hasSol ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setStage(s => (s >= 1 ? s : 1))}
              style={{
                border: '1px solid rgba(245,158,11,0.35)',
                background: stage >= 1 ? 'rgba(245,158,11,0.14)' : 'var(--surface-2)',
                color: '#d97706', borderRadius: '10px', padding: '0.42rem 0.8rem',
                fontSize: '0.78rem', fontWeight: 750, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem'
              }}
            >
              <Lightbulb size={14} />
              <span>1. Indice</span>
            </button>
            <button
              type="button"
              onClick={() => setStage(s => (s >= 2 ? s : 2))}
              style={{
                border: '1px solid rgba(99,102,241,0.35)',
                background: stage >= 2 ? 'rgba(99,102,241,0.14)' : 'var(--surface-2)',
                color: '#6366f1', borderRadius: '10px', padding: '0.42rem 0.8rem',
                fontSize: '0.78rem', fontWeight: 750, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem'
              }}
            >
              <Compass size={14} />
              <span>2. Méthode / Étape 1</span>
            </button>
            <button
              type="button"
              onClick={() => setStage(3)}
              style={{
                border: '1px solid rgba(16,185,129,0.4)',
                background: stage >= 3 ? 'rgba(16,185,129,0.16)' : 'var(--surface-2)',
                color: '#10b981', borderRadius: '10px', padding: '0.42rem 0.85rem',
                fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem'
              }}
            >
              <CheckCircle2 size={14} />
              <span>3. Corrigé complet</span>
            </button>
          </div>

          {stage === 1 && stages.hint && (
            <div style={{ padding: '0.85rem', borderRadius: '12px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.22)', fontSize: '0.9rem', lineHeight: 1.65 }}>
              {renderWithMath(stages.hint)}
            </div>
          )}

          {stage === 2 && stages.step1 && (
            <div style={{ padding: '0.85rem', borderRadius: '12px', background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.22)', fontSize: '0.9rem', lineHeight: 1.65 }}>
              {renderWithMath(stages.step1)}
            </div>
          )}

          {stage >= 3 && (
            <div style={{ padding: '0.95rem', borderRadius: '12px', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', fontSize: '0.92rem', lineHeight: 1.7 }}>
              {renderWithMath(stages.fullSolution)}
            </div>
          )}
        </div>
      ) : (
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
          Corrigé détaillé non encore rédigé pour cette section. Utilisez le bouton WhatsApp ci-dessous pour demander de l’aide au professeur.
        </div>
      )}
    </div>
  );
}

export default function PublicQrResolverPage({ legacySolve = false }) {
  const { code: routeCode } = useParams();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confusedSent, setConfusedSent] = useState(false);

  const code = useMemo(() => {
    if (routeCode) return routeCode;
    return searchParams.get('code') || 'solve';
  }, [routeCode, searchParams]);

  const loadQr = async (pinVal = '') => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchPublicQrPayload(code, {
        l: searchParams.get('l') || searchParams.get('lessonId') || searchParams.get('id') || '',
        e: searchParams.get('e') || searchParams.get('ex') || '',
        q: searchParams.get('q') || '',
        preview: searchParams.get('preview') || '',
        noCount: searchParams.get('noCount') || (legacySolve && !routeCode ? '' : ''),
        pin: pinVal
      });
      setPayload(data);
    } catch (err) {
      setError(err.message || 'Lien QR introuvable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // Countdown tick if scheduled
  useEffect(() => {
    if (payload?.status !== 'scheduled' || !payload?.unlockAt) return undefined;
    const t = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= Date.parse(payload.unlockAt)) {
        clearInterval(t);
        loadQr(pinInput);
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload?.status, payload?.unlockAt]);

  const waUrl = useMemo(() => {
    const rawPhone = payload?.branding?.profPhone || '';
    const digits = cleanWhatsAppDigits(rawPhone);
    if (!digits) return '';
    const linkTitle = payload?.link?.title || payload?.solverData?.lessonTitle || 'ce document';
    const ref = payload?.link?.questionRef ? ` (${payload.link.questionRef})` : '';
    const msg = `Bonjour Professeur, je bloque sur "${linkTitle}"${ref} depuis le QR code sur L'CONQ.`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  }, [payload]);

  const handleConfused = async () => {
    if (confusedSent) return;
    setConfusedSent(true);
    await submitQrConfusedFeedback(code).catch(() => { });
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-main)', color: 'var(--text-main)', padding: '1.25rem 0.95rem 3rem' }}>
      <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Top Bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.65rem' }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none', color: 'var(--text-main)' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '10px',
              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <QrCode size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 900, fontSize: '0.96rem', letterSpacing: '0.02em' }}>L&apos;CONQ</div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Espace Solutions &amp; Ressources</div>
            </div>
          </Link>
          <Link to="/" className="btn-outline" style={{ padding: '0.4rem 0.8rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 700, textDecoration: 'none' }}>
            Accueil
          </Link>
        </div>

        {loading && (
          <div style={{ padding: '3rem 1rem', textAlign: 'center', background: 'var(--bg-card)', borderRadius: '20px', border: '1px solid var(--border)' }}>
            <Loader2 size={28} className="animate-spin" style={{ color: 'var(--violet)', margin: '0 auto 0.6rem' }} />
            <div style={{ fontWeight: 700 }}>Chargement du contenu intelligent...</div>
          </div>
        )}

        {!loading && error && (
          <div style={{ padding: '2rem 1.25rem', textAlign: 'center', background: 'var(--bg-card)', borderRadius: '20px', border: '1px solid rgba(239,68,68,0.35)' }}>
            <ShieldAlert size={34} style={{ color: '#ef4444', margin: '0 auto 0.6rem' }} />
            <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.1rem' }}>Lien QR indisponible</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>{error}</p>
          </div>
        )}

        {/* Locked / Disabled / Expired / Scheduled / PIN States */}
        {!loading && !error && payload?.status === 'locked' && (
          <div style={{ padding: '2.2rem 1.25rem', textAlign: 'center', background: 'var(--bg-card)', borderRadius: '22px', border: '1px solid rgba(239,68,68,0.3)' }}>
            <div style={{ width: '58px', height: '58px', borderRadius: '18px', background: 'rgba(239,68,68,0.12)', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.9rem' }}>
              <Lock size={28} />
            </div>
            <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.2rem', fontWeight: 850 }}>
              Devoir en cours — Corrigé temporairement verrouillé
            </h2>
            <p style={{ margin: '0 auto', maxWidth: '460px', color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
              Le professeur a verrouillé l’accès au corrigé de <strong>{payload.link?.title}</strong> pendant l’épreuve. Re-scannez ce même QR code après l’ouverture du corrigé !
            </p>
          </div>
        )}

        {!loading && !error && payload?.status === 'scheduled' && (
          <div style={{ padding: '2.2rem 1.25rem', textAlign: 'center', background: 'var(--bg-card)', borderRadius: '22px', border: '1px solid rgba(245,158,11,0.35)' }}>
            <div style={{ width: '58px', height: '58px', borderRadius: '18px', background: 'rgba(245,158,11,0.14)', color: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.9rem' }}>
              <Clock size={28} />
            </div>
            <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.18rem', fontWeight: 850 }}>
              Ouverture programmée du corrigé
            </h2>
            <p style={{ margin: '0 0 1rem', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              {payload.link?.title} — disponible automatiquement dans :
            </p>
            <div style={{
              display: 'inline-block', padding: '0.65rem 1.35rem', borderRadius: '14px',
              background: 'rgba(245,158,11,0.12)', color: '#d97706', fontWeight: 900, fontSize: '1.35rem', letterSpacing: '0.04em'
            }}>
              {formatCountdown(payload.unlockAt, nowMs)}
            </div>
          </div>
        )}

        {!loading && !error && (payload?.status === 'disabled' || payload?.status === 'expired') && (
          <div style={{ padding: '2rem 1.25rem', textAlign: 'center', background: 'var(--bg-card)', borderRadius: '22px', border: '1px solid var(--border)' }}>
            <ShieldAlert size={32} style={{ color: 'var(--text-muted)', margin: '0 auto 0.6rem' }} />
            <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.1rem' }}>
              {payload.status === 'expired' ? 'Ce lien QR a expiré' : 'Ce lien QR est actuellement désactivé'}
            </h2>
          </div>
        )}

        {!loading && !error && payload?.status === 'pin_required' && (
          <form
            onSubmit={(e) => { e.preventDefault(); loadQr(pinInput); }}
            style={{ padding: '2rem 1.25rem', textAlign: 'center', background: 'var(--bg-card)', borderRadius: '22px', border: '1px solid rgba(99,102,241,0.35)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}
          >
            <div style={{ width: '54px', height: '54px', borderRadius: '16px', background: 'rgba(99,102,241,0.14)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <KeyRound size={26} />
            </div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 850 }}>Code PIN requis par le professeur</h2>
            {payload.pinInvalid && (
              <div style={{ color: '#ef4444', fontSize: '0.82rem', fontWeight: 700 }}>Code PIN incorrect, veuillez réessayer.</div>
            )}
            <input
              type="text"
              className="input-control"
              value={pinInput}
              onChange={e => setPinInput(e.target.value)}
              placeholder="Entrez le code PIN..."
              style={{ maxWidth: '220px', textAlign: 'center', fontSize: '1.1rem', fontWeight: 800, letterSpacing: '0.15em', borderRadius: '12px', padding: '0.55rem' }}
            />
            <button type="submit" className="btn" style={{ padding: '0.55rem 1.35rem', borderRadius: '11px', fontWeight: 800 }}>
              Déverrouiller
            </button>
          </form>
        )}

        {/* Ready External URL / Video / WhatsApp */}
        {!loading && !error && payload?.status === 'ready' && payload?.redirectUrl && (
          <div style={{ padding: '2rem 1.35rem', textAlign: 'center', background: 'var(--bg-card)', borderRadius: '22px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.9rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 850 }}>{payload.link?.title}</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.86rem' }}>
              Ressource liée prête à être ouverte :
            </p>
            <a
              href={payload.redirectUrl}
              target="_blank"
              rel="noreferrer"
              className="btn"
              style={{ padding: '0.68rem 1.4rem', borderRadius: '12px', fontWeight: 800, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
            >
              <span>Ouvrir maintenant</span>
              <ExternalLink size={16} />
            </a>
          </div>
        )}

        {/* Ready Micro-Solver Content */}
        {!loading && !error && payload?.status === 'ready' && payload?.solverData && (
          <>
            <div style={{
              padding: '1.15rem 1.25rem', borderRadius: '18px',
              background: 'linear-gradient(135deg, rgba(99,102,241,0.12), rgba(16,185,129,0.08))',
              border: '1px solid rgba(99,102,241,0.22)'
            }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--violet)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Micro-Solveur Pédagogique · L&apos;CONQ
              </div>
              <h1 style={{ margin: '0.25rem 0 0', fontSize: '1.2rem', fontWeight: 850 }}>
                {payload.link?.title || payload.solverData.lessonTitle}
              </h1>
            </div>

            {Array.isArray(payload.solverData.items) ? (
              payload.solverData.items.map(it => (
                <ProgressiveSectionCard
                  key={it.index}
                  item={it}
                  progressiveReveal={payload.progressiveReveal !== false}
                />
              ))
            ) : (
              <ProgressiveSectionCard
                item={payload.solverData}
                progressiveReveal={payload.progressiveReveal !== false}
              />
            )}

            {/* Student Help Footer */}
            <div style={{
              padding: '1rem 1.15rem', borderRadius: '16px', background: 'var(--bg-card)',
              border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem'
            }}>
              <button
                type="button"
                disabled={confusedSent}
                onClick={handleConfused}
                className="btn-outline"
                style={{
                  padding: '0.5rem 0.9rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 750,
                  display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                  color: confusedSent ? '#10b981' : '#ec4899'
                }}
              >
                <HelpCircle size={15} />
                <span>{confusedSent ? 'Signalé au professeur ✓' : 'Je n’ai pas compris ce passage'}</span>
              </button>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {payload.isPubliclyApproved && payload.link?.lessonId && (
                  <Link
                    to={`/vitrine/lesson/${payload.link.lessonId}`}
                    className="btn-outline"
                    style={{ padding: '0.5rem 0.9rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 750, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <BookOpen size={15} />
                    <span>Voir la fiche complète</span>
                    <ArrowRight size={14} />
                  </Link>
                )}
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn"
                    style={{
                      padding: '0.5rem 1rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 800,
                      textDecoration: 'none', background: '#10b981', border: 'none', color: '#fff',
                      display: 'inline-flex', alignItems: 'center', gap: '0.4rem'
                    }}
                  >
                    <MessageCircle size={15} />
                    <span>Demander au Professeur</span>
                  </a>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
