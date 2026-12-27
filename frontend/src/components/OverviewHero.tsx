import { ArrowRight, Mic } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FeatureBanner } from './FeatureBanner';
import '../overview-hero.css';

const illustrationDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The chart is a labelled illustration, not a summary of the signed-in user's activity. */
export function OverviewHero() {
  return (
    <div className="overview-responsive-banner">
      <div className="overview-upload-banner">
        <Link className="overview-upload-link" to="/app/interviews" aria-label="Start Practicing">
          <FeatureBanner feature="overview" />
        </Link>
        <p className="overview-upload-caption">Workspace illustration</p>
      </div>
    <section className="overview-hero" aria-labelledby="overview-hero-title">
      <div className="overview-hero-copy">
        <div className="overview-hero-brand">
          <img src="/brand/skillnex-mark.png" alt="" width="46" height="50" />
          <span>SkillNex</span>
        </div>
        <span className="overview-hero-pill">YOUR WORKSPACE</span>
        <h2 className="overview-hero-title" id="overview-hero-title">
          <span>Craft your resume.</span>
          <span>Crack your interview.</span>
        </h2>
        <p className="overview-hero-description">
          One workspace for students to prepare, practice and track progress.
        </p>
        <Link className="overview-hero-cta" to="/app/interviews">
          Start Practicing
          <ArrowRight size={19} aria-hidden="true" />
        </Link>
      </div>

      <div className="overview-hero-window">
        <div className="overview-hero-window-bar" aria-hidden="true">
          <span className="overview-hero-window-dots"><i /><i /><i /></span>
          <span className="overview-hero-address">skillnex · workspace</span>
        </div>
        <div className="overview-hero-window-body">
          <div className="overview-hero-chart-heading">
            <h3>Practice this week</h3>
            <span className="overview-hero-illustration">Illustration</span>
          </div>
          <div className="overview-hero-chart" aria-hidden="true">
            {illustrationDays.map((day, index) => (
              <div className="overview-hero-day" key={day}>
                <div className="overview-hero-bar-track">
                  <span className={'overview-hero-bar overview-hero-bar--' + index} />
                </div>
                <span className="overview-hero-day-label">{day}</span>
              </div>
            ))}
          </div>
          <Link
            className="overview-hero-interview"
            to="/app/interviews"
            aria-label="Start a mock interview"
          >
            <span className="overview-hero-interview-name"><Mic size={17} aria-hidden="true" />Mock Interview</span>
            <span className="overview-hero-interview-action">Start <ArrowRight size={17} aria-hidden="true" /></span>
          </Link>
        </div>
      </div>
    </section>
    </div>
  );
}
