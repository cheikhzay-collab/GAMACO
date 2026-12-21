import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Zap, AlertCircle, Clock, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LconqLogo from '../components/LconqLogo';

export default function Login() {
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const isExpired = queryParams.get('expired') === '1';
  const isInactive = queryParams.get('inactive') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleAuthSubmit = async (e) => {
    e?.preventDefault();
    setIsLoading(true);
    setErrorMsg('');

    try {
      const loggedUser = await login(email.trim(), password);
      navigate(loggedUser?.role === 'admin' ? '/admin/dashboard' : '/dashboard');
    } catch (err) {
      console.error('[Auth] Error:', err);
      let msg = err.message || 'Une erreur est survenue.';
      if (msg.includes('Invalid login credentials') || msg.includes('Identifiants incorrects')) {
        msg = 'Identifiants invalides. Veuillez vérifier votre adresse e-mail et votre mot de passe.';
      }
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100dvh',
      display: 'flex',
      background: 'var(--bg-base)',
      color: 'var(--text-main)',
      fontFamily: 'Inter, system-ui, sans-serif'
    }}>
      {/* ── Left — decorative panel (hidden on mobile via CSS) ── */}
      <div style={{
        flex: '0 0 42%',
        background: 'linear-gradient(145deg, var(--violet) 0%, #312e81 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '3rem',
        position: 'relative',
        overflow: 'hidden'
      }} className="login-left-panel">
        {/* Ambient blobs */}
        <div style={{ position: 'absolute', top: '-60px', right: '-60px', width: 240, height: 240, borderRadius: '50%', background: 'rgba(255,255,255,0.07)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: '-40px', left: '-40px', width: 180, height: 180, borderRadius: '50%', background: 'rgba(255,255,255,0.06)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', color: '#fff', maxWidth: 360 }}>
          <LconqLogo
            size={64}
            textSize="2.2rem"
            variant="light"
            style={{
              flexDirection: 'column',
              gap: '1rem',
              marginBottom: '1.5rem',
              justifyContent: 'center'
            }}
          />
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 0.5rem 0', color: '#fff' }}>
            L&apos;excellence pédagogique
          </h2>
          <p style={{ opacity: 0.85, fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 2rem 0' }}>
            La plateforme de préparation aux concours propulsée par l&apos;IA — Médecine, ENSA, ENSAM.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', textAlign: 'left', background: 'rgba(0,0,0,0.15)', padding: '1.25rem 1.5rem', borderRadius: 'var(--radius-lg)' }}>
            {[
              'Algorithme SRS Anki-Grade (Répétition espacée)',
              'Banque nationale officielle 2010–2026',
              'Barème strict des concours et classement direct',
            ].map(f => (
              <div key={f} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.88rem', opacity: 0.95 }}>
                <Zap size={16} color="#34d399" style={{ flexShrink: 0 }} />
                <span>{f}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Right — strict authenticated sign-in form ── */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(1.5rem, 5vw, 3rem) clamp(1rem, 4vw, 2rem)' }}>
        <div style={{ width: '100%', maxWidth: 420 }}>
          {/* Mobile-only Logo */}
          <div className="login-mobile-logo" style={{ display: 'none', marginBottom: '1.5rem', justifyContent: 'center' }}>
            <LconqLogo size={42} textSize="1.5rem" />
          </div>

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.35rem 0.75rem',
            borderRadius: '99px',
            background: 'var(--violet-soft)',
            border: '1px solid rgba(99, 102, 241, 0.22)',
            color: 'var(--violet)',
            fontSize: '0.75rem',
            fontWeight: 700,
            marginBottom: '1rem',
          }}>
            <ShieldCheck size={14} />
            <span>Accès privé &amp; sécurisé</span>
          </div>

          <h1 style={{ fontSize: 'clamp(1.6rem, 4vw, 2rem)', fontWeight: 800, marginBottom: '0.4rem', letterSpacing: '-0.02em', color: 'var(--text-main)' }}>
            Connexion à votre espace
          </h1>
          <p style={{ color: 'var(--text-muted)', marginBottom: '1.75rem', fontSize: '0.92rem' }}>
            Entrez vos identifiants personnels pour accéder à votre espace.
          </p>

          {/* Session Expiry or Inactivity Alert */}
          {(isExpired || isInactive) && !errorMsg && (
            <div style={{
              background: 'rgba(245, 158, 11, 0.08)',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              padding: '0.875rem 1rem',
              borderRadius: '12px',
              color: '#d97706',
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.625rem',
              marginBottom: '1.25rem'
            }}>
              <Clock size={18} style={{ flexShrink: 0 }} />
              <span style={{ fontWeight: 600 }}>
                {isExpired
                  ? 'Votre session a expiré. Veuillez vous reconnecter.'
                  : "Déconnexion automatique après 30 minutes d'inactivité."}
              </span>
            </div>
          )}

          {/* Error Alert Display */}
          {errorMsg && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              padding: '0.875rem 1rem',
              borderRadius: '12px',
              color: 'var(--danger)',
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              marginBottom: '1.25rem'
            }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span style={{ fontWeight: 500 }}>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} autoComplete="on" style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
            <div className="input-group">
              <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>
                Adresse email
              </label>
              <input
                type="email"
                name="email"
                autoComplete="email"
                className="input-control"
                placeholder="votre@email.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                disabled={isLoading}
                required
                style={{ width: '100%', boxSizing: 'border-box' }}
              />
            </div>

            <div className="input-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  Mot de passe
                </label>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPwd ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  className="input-control"
                  placeholder="••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  disabled={isLoading}
                  required
                  style={{ paddingRight: '3rem', width: '100%', boxSizing: 'border-box' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd(p => !p)}
                  disabled={isLoading}
                  aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  style={{ position: 'absolute', right: '0.875rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-subtle)', cursor: 'pointer' }}
                >
                  {showPwd ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isLoading}
              style={{
                width: '100%',
                justifyContent: 'center',
                padding: '0.9rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                borderRadius: 'var(--radius-md)',
                marginTop: '0.35rem',
                cursor: 'pointer'
              }}
            >
              {isLoading ? 'Vérification en cours...' : 'Se connecter'}
            </button>
          </form>

          <div style={{
            marginTop: '1.5rem',
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            background: 'var(--bg-glass)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            fontSize: '0.78rem',
            color: 'var(--text-muted)',
            lineHeight: 1.45,
          }}>
            <Lock size={15} style={{ flexShrink: 0, color: 'var(--violet)' }} />
            <span>
              Accès strictement réservé aux utilisateurs disposant d&apos;identifiants valides délivrés par l&apos;administration.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
