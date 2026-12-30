import { useEffect, useState } from 'react';
import { getExamById } from '../services/examService';
import QcmPrintStudioModal from '../components/QcmPrintStudioModal';

export default function PrintView() {
  const [status, setStatus] = useState('Chargement du Studio d’impression PDF…');
  const [error, setError] = useState(null);
  const [studioExam, setStudioExam] = useState(null);
  const [initialMode] = useState(() => {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('type') === 'corrige' ? 'corrige' : 'sujet';
  });

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const examId = urlParams.get('examId');

    let cancelled = false;

    const triggerRawHtmlPrint = async (html) => {
      document.documentElement.innerHTML = html;
      try {
        await document.fonts.ready;
      } catch {
        // Ignore font check errors
      }
      await new Promise((r) => setTimeout(r, 800));
      const hint = document.getElementById('printHint');
      if (hint) hint.style.display = 'none';
      window.print();
      if (hint) hint.style.display = 'flex';
    };

    if (examId) {
      setStatus('Téléchargement des données du QCM…');
      getExamById(examId)
        .then((data) => {
          if (cancelled) return;
          if (!data) {
            setError('Examen introuvable dans la bibliothèque.');
            return;
          }
          setStudioExam(data);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err?.message || 'Impossible de charger cet examen.');
          }
        });
      return () => {
        cancelled = true;
      };
    }

    // Legacy raw HTML fallback (non-QCM pages that push print_html into localStorage)
    try {
      const html = localStorage.getItem('print_html');
      if (html) {
        localStorage.removeItem('print_html');
        triggerRawHtmlPrint(html);
        return () => {
          cancelled = true;
        };
      }
    } catch (err) {
      console.error('Error reading print HTML:', err);
    }

    setError('Aucun document sélectionné pour l’impression.');
    return () => {
      cancelled = true;
    };
  }, []);

  if (studioExam) {
    return (
      <QcmPrintStudioModal
        exam={studioExam}
        initialMode={initialMode}
        standalone
        onClose={() => {
          if (window.history.length > 1) window.history.back();
          else window.location.href = '/';
        }}
      />
    );
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0f172a',
        color: '#f8fafc',
        fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
        padding: '2rem',
        textAlign: 'center',
      }}
    >
      {error ? (
        <div
          style={{
            maxWidth: 420,
            padding: '2rem',
            borderRadius: 16,
            background: 'rgba(30, 41, 59, 0.9)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
          }}
        >
          <h2 style={{ margin: '0 0 0.6rem', fontSize: '1.1rem', color: '#fca5a5' }}>
            Impossible d’ouvrir le document
          </h2>
          <p style={{ margin: '0 0 1.25rem', fontSize: '0.88rem', color: '#cbd5e1' }}>{error}</p>
          <button
            type="button"
            onClick={() => { window.location.href = '/'; }}
            style={{
              padding: '0.55rem 1.25rem',
              borderRadius: 10,
              border: 'none',
              background: '#3b82f6',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Retour à l’accueil
          </button>
        </div>
      ) : (
        <div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              border: '3px solid rgba(99, 102, 241, 0.25)',
              borderTopColor: '#6366f1',
              animation: 'spin 0.8s linear infinite',
              margin: '0 auto 1rem',
            }}
          />
          <p style={{ fontSize: '0.92rem', color: '#cbd5e1', fontWeight: 600 }}>{status}</p>
        </div>
      )}
    </div>
  );
}
