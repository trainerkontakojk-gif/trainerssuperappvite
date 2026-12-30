import { Suspense, useContext, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import {
  LandingAuthProvider,
  AuthContext,
} from "../components/LandingAuthClient";
import { LandingHeader } from "../components/landing/LandingHeader";
import { ModuleStory } from "../components/landing/ModuleStory";
import { prefersReducedMotion } from "../components/landing/reducedMotion";
import {
  SplitFlapBoard,
  type FlapFrame,
} from "../components/landing/SplitFlapBoard";
import {
  LANDING_MODULES,
  channelStyle,
} from "../components/landing/landingModules";
import "./landing.css";

const WORDMARK = ["Trainers", "SuperApp"] as const;

const HERO_INTRO: readonly FlapFrame[] = [
  {
    name: "modul-1",
    lines: ["KETIK", "PDKT"],
    inks: ["var(--ketik)", "var(--pdkt)"],
  },
  {
    name: "modul-2",
    lines: ["TELEFUN", "KTP"],
    inks: ["var(--telefun)", "var(--ktp)"],
  },
  {
    name: "modul-3",
    lines: ["SIDAK", "TNA"],
    inks: ["var(--sidak)", "var(--tna)"],
  },
];

const CYCLE = [
  {
    title: "Latihan",
    text: "Peserta berlatih komunikasi lewat chat, email, dan telepon.",
    uses: ["ketik", "pdkt", "telefun"],
  },
  {
    title: "Evaluasi",
    text: "Trainer meninjau profil peserta, skor audit, dan temuan yang berulang.",
    uses: ["sidak", "ktp"],
  },
  {
    title: "Perencanaan",
    text: "Trainer menentukan keterampilan yang perlu dilatih dan menyusun rencana untuk tiap tim.",
    uses: ["tna"],
  },
] as const;

const moduleCode = (id: string) =>
  LANDING_MODULES.find((item) => item.id === id)?.code ?? id;

function WorkflowCycle() {
  const ref = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = element.getBoundingClientRect();
      const progress = prefersReducedMotion()
        ? 1
        : Math.min(
            1,
            Math.max(
              0,
              (window.innerHeight * 0.8 - box.top) / (box.height * 0.9),
            ),
          );
      element.style.setProperty("--progress", progress.toFixed(4));
      setLit(
        CYCLE.filter(
          (_, index) => progress >= (index / (CYCLE.length - 1)) * 0.94,
        ).length,
      );
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, []);

  return (
    <section
      className="lp-container cycle-wrap"
      id="alur-kerja"
      aria-labelledby="workflow-title"
    >
      <div className="section-heading">
        <h2 id="workflow-title">Alur pelatihan</h2>
      </div>
      <div className="cycle" ref={ref}>
        <span className="cycle-track" aria-hidden="true">
          <i />
        </span>
        <ol className="cycle-list">
          {CYCLE.map((step, index) => (
            <li key={step.title} className={index < lit ? "lit" : undefined}>
              <span className="node" aria-hidden="true">
                {index + 1}
              </span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
              <span className="uses">
                {step.uses.map((id) => (
                  <span key={id} style={channelStyle(id)}>
                    {moduleCode(id)}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function FinalCta() {
  const { isCheckingAuth, isLoggedIn, openAuth } = useContext(AuthContext);
  return (
    <section className="lp-container final-cta" aria-labelledby="cta-title">
      <h2 id="cta-title">
        {isLoggedIn ? "Lanjutkan ke dashboard" : "Akses Trainers SuperApp"}
      </h2>
      {!isLoggedIn && !isCheckingAuth && (
        <p>
          Sudah punya akun? Masuk untuk membuka modul Anda. Jika belum, ajukan
          akses sesuai peran Anda di tim.
        </p>
      )}
      <div className="final-actions">
        {isCheckingAuth ? null : isLoggedIn ? (
          <Link to="/dashboard" className="button primary large">
            Buka dashboard
            <ArrowRight className="icon arrow-icon" aria-hidden="true" />
          </Link>
        ) : (
          <>
            <button
              type="button"
              className="button primary large"
              onClick={() => openAuth("login")}
            >
              Masuk ke platform
              <ArrowRight className="icon arrow-icon" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="button ghost large"
              onClick={() => openAuth("register")}
            >
              Ajukan akses
            </button>
          </>
        )}
        <Link className="button ghost large" to="/kegiatan">
          Kegiatan Trainers
        </Link>
      </div>
    </section>
  );
}

function LandingFooter() {
  const { isCheckingAuth, isLoggedIn, openAuth } = useContext(AuthContext);
  return (
    <footer className="site-footer">
      <div className="lp-container footer-grid">
        <div className="footer-board">
          <span className="sr-only">Trainers SuperApp</span>
          <SplitFlapBoard
            lines={WORDMARK}
            cols={8}
            ink="var(--fg)"
            interactive
          />
          <p className="footer-tagline">
            Platform pelatihan untuk tim layanan konsumen.
          </p>
        </div>
        <nav className="footer-nav" aria-label="Navigasi footer">
          <div>
            <h2 className="footer-title">Modul</h2>
            <ul className="modules">
              {LANDING_MODULES.map((item) => (
                <li key={item.id}>
                  <a href={`#modul-${item.id}`} style={channelStyle(item.id)}>
                    {item.code}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="footer-title">Platform</h2>
            <ul>
              <li>
                <a href="#alur-kerja">Alur pelatihan</a>
              </li>
              {isCheckingAuth ? null : isLoggedIn ? (
                <li>
                  <Link to="/dashboard">Dashboard</Link>
                </li>
              ) : (
                <>
                  <li>
                    <button type="button" onClick={() => openAuth("login")}>
                      Masuk
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => openAuth("register")}>
                      Ajukan akses
                    </button>
                  </li>
                </>
              )}
            </ul>
          </div>
        </nav>
      </div>
      <div className="lp-container">
        <div className="footer-bottom">
          <p>
            <span>© {new Date().getFullYear()} Trainers SuperApp</span>
          </p>
          <a href="#">Kembali ke atas</a>
        </div>
      </div>
    </footer>
  );
}

function LandingContent() {
  return (
    <div className="landing-wrapper">
      <a className="skip-link" href="#konten">
        Langsung ke konten
      </a>
      <LandingHeader />
      <main id="konten">
        <section className="lp-container hero" aria-labelledby="hero-title">
          <h1 id="hero-title" className="wordmark">
            <span className="sr-only">Trainers SuperApp</span>
            <SplitFlapBoard
              lines={WORDMARK}
              cols={8}
              ink="var(--fg)"
              intro={HERO_INTRO}
              finalFrame="wordmark"
              interactive
            />
          </h1>
          <a className="hero-cue" href="#modul">
            Lihat modul
          </a>
        </section>
        <ModuleStory />
        <WorkflowCycle />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}

export default function IndexPage() {
  return (
    <Suspense fallback={null}>
      <LandingAuthProvider>
        <LandingContent />
      </LandingAuthProvider>
    </Suspense>
  );
}
